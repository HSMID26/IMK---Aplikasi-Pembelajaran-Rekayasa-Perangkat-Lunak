import { query } from '../config/db.js';

/**
 * Pencarian global materi, submateri, dan ujian (mendukung Search Bar di Top Bar Figma)
 * GET /api/search?q=<keyword>
 * Menggunakan parameterized ILIKE query (aman dari SQL injection, tidak membocorkan kunci jawaban/data privat)
 */
export async function globalSearch(req, res, next) {
  try {
    const rawQuery = String(req.query.q || '').trim();

    if (rawQuery.length < 2) {
      return res.status(400).json({
        success: false,
        status: 'error',
        message: 'Kata kunci pencarian minimal 2 karakter.',
      });
    }

    const pattern = `%${rawQuery}%`;

    const [meetingsRes, submaterialsRes, examsRes] = await Promise.all([
      query(
        `SELECT id, meeting_number, title, description
         FROM meetings
         WHERE title ILIKE $1 OR description ILIKE $1
         ORDER BY meeting_number ASC
         LIMIT 12`,
        [pattern]
      ),
      query(
        `SELECT s.id, s.meeting_id, m.meeting_number, s.order_index, s.title
         FROM submaterials s
         JOIN meetings m ON m.id = s.meeting_id
         WHERE s.title ILIKE $1 OR s.content ILIKE $1
         ORDER BY m.meeting_number ASC, s.order_index ASC
         LIMIT 20`,
        [pattern]
      ),
      query(
        `SELECT e.id, e.type, e.meeting_id, m.meeting_number, e.title, e.description, e.duration_minutes, e.passing_score
         FROM exams e
         LEFT JOIN meetings m ON m.id = e.meeting_id
         WHERE e.title ILIKE $1 OR e.description ILIKE $1
         ORDER BY e.id ASC
         LIMIT 15`,
        [pattern]
      ),
    ]);

    res.status(200).json({
      success: true,
      status: 'success',
      query: rawQuery,
      data: {
        meetings: meetingsRes.rows,
        submaterials: submaterialsRes.rows,
        exams: examsRes.rows,
      },
    });
  } catch (err) {
    next(err);
  }
}
