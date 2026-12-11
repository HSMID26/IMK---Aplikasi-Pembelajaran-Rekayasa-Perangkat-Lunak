const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^(\+62|62|0)8[1-9][0-9]{6,11}$/;
const DIGITS_ONLY = /^\d+$/;

function addError(errors, field, message) {
  if (!errors[field]) errors[field] = [];
  errors[field].push(message);
}

export function normalizePhone(rawPhone) {
  if (!rawPhone || typeof rawPhone !== 'string') return '';
  const cleaned = rawPhone.trim().replace(/[\s\-()]/g, '');
  if (cleaned.startsWith('08')) {
    return `+62${cleaned.slice(1)}`;
  }
  if (cleaned.startsWith('628')) {
    return `+${cleaned}`;
  }
  return cleaned;
}

export function parseBoolean(value) {
  return value === true || value === 'true' || value === '1' || value === 1;
}

function validateCommonFields(body, errors) {
  const fullName = (body.full_name || body.name || '').trim();
  const email = (body.email || '').trim().toLowerCase();
  const phone = normalizePhone(body.phone || '');
  const password = body.password || '';
  const confirmPassword = body.confirm_password ?? body.confirmPassword ?? '';
  const termsAccepted = parseBoolean(body.terms_accepted ?? body.accept_terms ?? body.agree_terms);

  if (fullName.length < 2 || fullName.length > 100) {
    addError(errors, 'full_name', 'Nama lengkap wajib diisi (2–100 karakter).');
  }
  if (!email || !EMAIL_REGEX.test(email)) {
    addError(errors, 'email', 'Format email tidak valid.');
  }
  if (!phone || !PHONE_REGEX.test(phone)) {
    addError(errors, 'phone', 'Nomor telepon Indonesia tidak valid (contoh: 081234567890 atau +6281234567890).');
  }
  if (typeof password !== 'string' || password.length < 8) {
    addError(errors, 'password', 'Password minimal 8 karakter.');
  }
  if (password !== confirmPassword) {
    addError(errors, 'confirm_password', 'Konfirmasi password harus sama dengan password.');
  }
  if (!termsAccepted) {
    addError(errors, 'terms_accepted', 'Anda wajib menyetujui syarat dan ketentuan RPLearn.');
  }

  return { fullName, email, phone, password, termsAccepted };
}

export function validateMentorTeacherPayload(body, file) {
  const errors = {};
  const common = validateCommonFields(body, errors);

  const educationLevel = (body.education_level || '').trim().toUpperCase();
  const schoolName = (body.school_name || '').trim();
  const nuptk = body.nuptk ? String(body.nuptk).trim() : null;
  const nip = body.nip ? String(body.nip).trim() : null;

  if (!['SMA', 'SMK'].includes(educationLevel)) {
    addError(errors, 'education_level', 'Jenjang sekolah harus SMA atau SMK.');
  }
  if (schoolName.length < 3) {
    addError(errors, 'school_name', 'Nama sekolah wajib diisi (minimal 3 karakter).');
  }
  if (nuptk && (!DIGITS_ONLY.test(nuptk) || nuptk.length < 10 || nuptk.length > 20)) {
    addError(errors, 'nuptk', 'NUPTK harus berupa angka 10–20 digit.');
  }
  if (nip && (!DIGITS_ONLY.test(nip) || nip.length < 8 || nip.length > 25)) {
    addError(errors, 'nip', 'NIP harus berupa angka 8–25 digit.');
  }
  if (!file) {
    addError(errors, 'identity_document', 'Dokumen identitas profesi wajib diunggah (PDF/JPG/PNG).');
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    data: {
      ...common,
      educationLevel,
      schoolName,
      nuptk: nuptk || null,
      nip: nip || null,
    },
  };
}

export function validateMentorLecturerPayload(body, file) {
  const errors = {};
  const common = validateCommonFields(body, errors);

  const universityName = (body.university_name || '').trim();
  const studyProgram = (body.study_program || '').trim();
  const lecturerIdentityType = (body.lecturer_identity_type || '').trim().toUpperCase();
  const lecturerIdentityNumber = (body.lecturer_identity_number || '').trim();
  const nip = body.nip ? String(body.nip).trim() : null;

  if (universityName.length < 3) {
    addError(errors, 'university_name', 'Nama perguruan tinggi wajib diisi.');
  }
  if (studyProgram.length < 2) {
    addError(errors, 'study_program', 'Program studi wajib diisi.');
  }
  if (!['NIDN', 'NIDK'].includes(lecturerIdentityType)) {
    addError(errors, 'lecturer_identity_type', 'Jenis identitas dosen harus NIDN atau NIDK.');
  }
  if (!lecturerIdentityNumber || !DIGITS_ONLY.test(lecturerIdentityNumber) || lecturerIdentityNumber.length !== 10) {
    addError(errors, 'lecturer_identity_number', 'Nomor NIDN/NIDK wajib berupa 10 digit angka.');
  }
  if (nip && (!DIGITS_ONLY.test(nip) || nip.length < 8 || nip.length > 25)) {
    addError(errors, 'nip', 'NIP harus berupa angka 8–25 digit.');
  }
  if (!file) {
    addError(errors, 'identity_document', 'Dokumen identitas dosen wajib diunggah (PDF/JPG/PNG).');
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    data: {
      ...common,
      universityName,
      studyProgram,
      lecturerIdentityType,
      lecturerIdentityNumber,
      nip: nip || null,
    },
  };
}

export function validateStudentSchoolPayload(body) {
  const errors = {};
  const common = validateCommonFields(body, errors);

  const educationLevel = (body.education_level || '').trim().toUpperCase();
  const schoolName = (body.school_name || '').trim();
  const nis = body.nis ? String(body.nis).trim() : null;
  const nisn = body.nisn ? String(body.nisn).trim() : null;
  const invitationCode = (body.invitation_code || '').trim().toUpperCase();

  if (!['SMA', 'SMK'].includes(educationLevel)) {
    addError(errors, 'education_level', 'Jenjang pendidikan harus SMA atau SMK.');
  }
  if (schoolName.length < 3) {
    addError(errors, 'school_name', 'Nama sekolah wajib diisi.');
  }
  if (nis && !DIGITS_ONLY.test(nis)) {
    addError(errors, 'nis', 'NIS harus berupa angka.');
  }
  if (nisn && (!DIGITS_ONLY.test(nisn) || nisn.length !== 10)) {
    addError(errors, 'nisn', 'NISN harus berupa 10 digit angka.');
  }
  if (!invitationCode) {
    addError(errors, 'invitation_code', 'Kode undangan Mentor wajib diisi.');
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    data: {
      ...common,
      educationLevel,
      schoolName,
      nis: nis || null,
      nisn: nisn || null,
      invitationCode,
    },
  };
}

export function validateStudentUniversityPayload(body) {
  const errors = {};
  const common = validateCommonFields(body, errors);

  const universityName = (body.university_name || '').trim();
  const studyProgram = (body.study_program || '').trim();
  const studentIdentityNumber = String(body.nim || body.nrp || body.student_identity_number || '').trim();
  const invitationCode = (body.invitation_code || '').trim().toUpperCase();

  if (universityName.length < 3) {
    addError(errors, 'university_name', 'Nama perguruan tinggi wajib diisi.');
  }
  if (studyProgram.length < 2) {
    addError(errors, 'study_program', 'Program studi wajib diisi.');
  }
  if (!studentIdentityNumber || studentIdentityNumber.length < 5) {
    addError(errors, 'nim', 'NIM atau NRP wajib diisi (minimal 5 karakter).');
  }
  if (!invitationCode) {
    addError(errors, 'invitation_code', 'Kode undangan Mentor wajib diisi.');
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    data: {
      ...common,
      universityName,
      studyProgram,
      studentIdentityNumber,
      invitationCode,
    },
  };
}
