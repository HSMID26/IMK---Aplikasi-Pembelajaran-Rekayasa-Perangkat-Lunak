import { query } from '../config/db.js';

/**
 * Controller Dashboard RPLearn
 * Menghitung ringkasan statistik pembelajaran nyata dari basis data PostgreSQL:
 * - Progres materi belajar mahasiswa
 * - Status penyelesaian modul pertemuan (1–12)
 * - Ringkasan kuis Exam Check & Final Exam
 * - Aktivitas dan materi yang terakhir diakses
 */
export async function getDashboardSummary(req, res, next) {
  try {
    const userId = req.user.id;

    // 1. Ambil Data Mahasiswa
    const userRes = await query(
      `SELECT id, name, email, role, avatar_url, study_start_date, study_end_date, created_at 
       FROM users WHERE id = $1`,
      [userId]
    );

    if (userRes.rows.length === 0) {
      return res.status(404).json({
        success: false,
        status: 'error',
        message: 'Pengguna tidak ditemukan.',
      });
    }

    const user = userRes.rows[0];

    // 2. Hitung Statistik Materi Pembelajaran
    const totalMeetingsRes = await query('SELECT COUNT(*)::int AS count FROM meetings');
    const totalMeetings = totalMeetingsRes.rows[0].count || 12;

    const totalSubmaterialsRes = await query('SELECT COUNT(*)::int AS count FROM submaterials');
    const totalSubmaterials = totalSubmaterialsRes.rows[0].count || 0;

    const completedSubmaterialsRes = await query(
      'SELECT COUNT(*)::int AS count FROM user_learning_progress WHERE user_id = $1',
      [userId]
    );
    const completedSubmaterials = completedSubmaterialsRes.rows[0].count || 0;

    const progressPercentage =
      totalSubmaterials > 0
        ? Math.round((completedSubmaterials / totalSubmaterials) * 100)
        : 0;

    // Hitung modul yang sudah tuntas (semua submaterinya selesai dibaca)
    const completedMeetingsRes = await query(
      `SELECT m.id, m.meeting_number, m.title, COUNT(s.id)::int as total_subs,
              COUNT(p.id)::int as completed_subs
       FROM meetings m
       JOIN submaterials s ON s.meeting_id = m.id
       LEFT JOIN user_learning_progress p ON p.submaterial_id = s.id AND p.user_id = $1
       GROUP BY m.id, m.meeting_number, m.title
       HAVING COUNT(s.id) = COUNT(p.id) AND COUNT(s.id) > 0;`,
      [userId]
    );
    const completedMeetingsCount = completedMeetingsRes.rows.length;

    // 3. Hitung Statistik Ujian (Exam Check & Final Exam) & Durasi Sesi Ujian Aktual (tanpa angka estimasi statis)
    const totalExamsRes = await query('SELECT COUNT(*)::int AS count FROM exams');
    const totalExams = totalExamsRes.rows[0].count || 13;

    const completedExamsRes = await query(
      `SELECT COUNT(DISTINCT a.exam_id)::int AS count, 
              COALESCE(AVG(a.score), 0)::numeric(5,1) as avg_score,
              COALESCE(MAX(a.score), 0)::numeric(5,1) as max_score,
              COALESCE(SUM(
                CASE
                  WHEN a.submitted_at IS NOT NULL AND a.started_at IS NOT NULL AND a.submitted_at >= a.started_at
                  THEN LEAST(COALESCE(e.duration_minutes, 90), EXTRACT(EPOCH FROM (a.submitted_at - a.started_at)) / 60.0)
                  ELSE 0
                END
              ), 0)::numeric(10,2) AS exam_minutes
       FROM exam_attempts a
       JOIN exams e ON e.id = a.exam_id
       WHERE a.user_id = $1 AND a.status = 'completed'`,
      [userId]
    );
    const completedExamsCount = completedExamsRes.rows[0].count || 0;
    const averageScore = parseFloat(completedExamsRes.rows[0].avg_score || 0);
    const examStudyMinutes = Math.round(parseFloat(completedExamsRes.rows[0].exam_minutes || 0));

    // Durasi baca materi aktual dari tabel learning_sessions (terpisah dari durasi ujian)
    const materialTimeRes = await query(
      `SELECT COALESCE(SUM(duration_seconds), 0)::int AS total_seconds
       FROM learning_sessions
       WHERE user_id = $1 AND status IN ('completed', 'expired')`,
      [userId]
    );
    const materialStudyMinutes = Math.round((materialTimeRes.rows[0].total_seconds || 0) / 60);
    const totalStudyMinutes = materialStudyMinutes + examStudyMinutes;

    const finalExamAttemptRes = await query(
      `SELECT a.id, a.score, a.status, a.submitted_at 
       FROM exam_attempts a
       JOIN exams e ON e.id = a.exam_id
       WHERE a.user_id = $1 AND e.type = 'final_exam' AND a.status = 'completed'
       ORDER BY a.score DESC LIMIT 1`,
      [userId]
    );
    const hasPassedFinalExam = finalExamAttemptRes.rows.length > 0 && finalExamAttemptRes.rows[0].score >= 75;

    // 4. Modul Terakhir Diakses / Dipelajari (Recent Learning Activities)
    const recentMaterialsRes = await query(
      `SELECT m.id as meeting_id, m.meeting_number, m.title as meeting_title, 
              s.id as submaterial_id, s.title as submaterial_title, 
              p.completed_at
       FROM user_learning_progress p
       JOIN submaterials s ON s.id = p.submaterial_id
       JOIN meetings m ON m.id = s.meeting_id
       WHERE p.user_id = $1
       ORDER BY p.completed_at DESC
       LIMIT 3`,
      [userId]
    );

    // Jika belum ada aktivitas, sediakan 3 modul pertama sebagai rekomendasi
    let recentModules = recentMaterialsRes.rows;
    if (recentModules.length === 0) {
      const defaultModules = await query(
        `SELECT id as meeting_id, meeting_number, title as meeting_title, created_at as completed_at 
         FROM meetings ORDER BY meeting_number ASC LIMIT 3`
      );
      recentModules = defaultModules.rows.map((row) => ({
        ...row,
        submaterial_id: null,
        submaterial_title: 'Mulai Pembelajaran',
      }));
    }

    res.status(200).json({
      success: true,
      status: 'success',
      message: 'Ringkasan data dashboard berhasil dimuat.',
      data: {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          avatar_url: user.avatar_url,
          study_start_date: user.study_start_date,
          study_end_date: user.study_end_date,
        },
        learning_progress: {
          total_meetings: totalMeetings,
          completed_meetings: completedMeetingsCount,
          total_submaterials: totalSubmaterials,
          completed_submaterials: completedSubmaterials,
          progress_percentage: progressPercentage,
          material_study_minutes: materialStudyMinutes,
          exam_study_minutes: examStudyMinutes,
          total_study_minutes: totalStudyMinutes,
        },
        exam_summary: {
          total_exams: totalExams,
          completed_exams: completedExamsCount,
          average_score: averageScore,
          final_exam_completed: finalExamAttemptRes.rows.length > 0,
          final_exam_passed: hasPassedFinalExam,
        },
        recent_modules: recentModules,
      },
    });
  } catch (err) {
    next(err);
  }
}
