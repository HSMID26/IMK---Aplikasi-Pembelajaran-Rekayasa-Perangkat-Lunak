import { pool } from '../config/db.js';

/**
 * Event Producer terpusat untuk menyimpan notifikasi pengguna dengan pencegahan duplikasi (event_key).
 * Hanya menerima userId penerima yang sah dan menggunakan parameterized query.
 */
export async function createNotification(
  { userId, type = 'info', title, message, eventKey = null },
  dbClient = pool
) {
  if (!userId || !title || !message) return null;

  const result = await dbClient.query(
    `INSERT INTO notifications (user_id, type, title, message, event_key)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (user_id, event_key) WHERE event_key IS NOT NULL DO NOTHING
     RETURNING id, user_id, type, title, message, is_read, created_at`,
    [userId, type, title, message, eventKey]
  );

  return result.rows[0] || null;
}

/**
 * Event 1: Mentor membuat undangan (jika student_email sudah terdaftar atau konfirmasi ke Mentor)
 */
export async function notifyInvitationCreated({ mentorId, invitationId, code, studentEmail }, dbClient = pool) {
  await createNotification(
    {
      userId: mentorId,
      type: 'invitation',
      title: 'Undangan Pelajar Dibuat',
      message: studentEmail
        ? `Kode undangan ${code} telah dibuat untuk ${studentEmail}.`
        : `Kode undangan ${code} berhasil dibuat dan siap dibagikan ke Pelajar.`,
      eventKey: `invitation_created:${invitationId}`,
    },
    dbClient
  );
}

/**
 * Event 2: Pelajar menerima & menggunakan undangan Mentor untuk mendaftar
 */
export async function notifyStudentJoinedInvitation(
  { mentorId, studentId, studentName, invitationId },
  dbClient = pool
) {
  await createNotification(
    {
      userId: mentorId,
      type: 'student_joined',
      title: 'Pelajar Baru Bergabung',
      message: `${studentName} telah mendaftar menggunakan kode undangan Anda.`,
      eventKey: `student_joined:${invitationId}:${studentId}`,
    },
    dbClient
  );

  await createNotification(
    {
      userId: studentId,
      type: 'welcome',
      title: 'Selamat Datang di RPLearn',
      message: 'Akun Anda telah terhubung dengan Mentor. Verifikasi email untuk mulai belajar.',
      eventKey: `student_welcome:${studentId}`,
    },
    dbClient
  );
}

/**
 * Event 3: Penyelesaian ujian & hasil ujian tersedia (untuk Student & Mentor terhubung)
 */
export async function notifyExamCompleted(
  { studentId, studentName, attemptId, examTitle, score, passed },
  dbClient = pool
) {
  const statusText = passed ? 'Lulus' : 'Belum Lulus';

  await createNotification(
    {
      userId: studentId,
      type: 'exam_result',
      title: `Hasil ${examTitle} Tersedia`,
      message: `Anda menyelesaikan ${examTitle} dengan nilai ${score} (${statusText}).`,
      eventKey: `exam_completed_student:${attemptId}`,
    },
    dbClient
  );

  // Jika Pelajar terhubung dengan Mentor, kirim notifikasi ke Mentor pemiliknya saja
  const mentorRes = await dbClient.query(
    'SELECT mentor_id FROM student_profiles WHERE user_id = $1 AND mentor_id IS NOT NULL',
    [studentId]
  );

  if (mentorRes.rows.length > 0) {
    const mentorId = mentorRes.rows[0].mentor_id;
    await createNotification(
      {
        userId: mentorId,
        type: 'student_exam_result',
        title: `Hasil Ujian Pelajar: ${studentName}`,
        message: `${studentName} menyelesaikan ${examTitle} dengan skor ${score} (${statusText}).`,
        eventKey: `exam_completed_mentor:${attemptId}`,
      },
      dbClient
    );
  }
}

/**
 * Event 4: Keputusan persetujuan atau penolakan pendaftaran Mentor oleh Admin
 */
export async function notifyMentorApprovalDecision(
  { mentorId, decision, reason = null },
  dbClient = pool
) {
  const isApproved = decision === 'approved';
  await createNotification(
    {
      userId: mentorId,
      type: 'mentor_approval',
      title: isApproved ? 'Pendaftaran Mentor Disetujui' : 'Pendaftaran Mentor Ditolak',
      message: isApproved
        ? 'Selamat! Pendaftaran Mentor Anda telah disetujui oleh pengelola RPLearn.'
        : `Pendaftaran Mentor Anda ditolak. Alasan: ${reason || 'Dokumen tidak memenuhi syarat.'}`,
      eventKey: `mentor_approval:${mentorId}:${decision}`,
    },
    dbClient
  );
}

/**
 * Event 5: Pelajar menuntaskan seluruh submateri pada satu modul pertemuan
 */
export async function notifyModuleCompleted({ studentId, meetingNumber, meetingTitle }, dbClient = pool) {
  await createNotification(
    {
      userId: studentId,
      type: 'learning_progress',
      title: `Modul ${meetingNumber} Selesai`,
      message: `Selamat! Anda telah menyelesaikan seluruh submateri pada Modul ${meetingNumber}: ${meetingTitle}.`,
      eventKey: `module_completed:${studentId}:${meetingNumber}`,
    },
    dbClient
  );
}
