export function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    status: 'error',
    message: `Endpoint tidak ditemukan: ${req.method} ${req.originalUrl}`,
  });
}

export function errorHandler(err, req, res, next) {
  // Cegah kebocoran kredensial, query SQL, atau connection string sensitif
  const statusCode = err.status || err.statusCode || 500;
  const isServerError = statusCode >= 500;

  const safeMessage = isServerError
    ? 'Terjadi kesalahan internal pada server.'
    : (err.message || 'Permintaan tidak valid.').replace(/:[^:@/]+@/, ':***@');

  if (process.env.NODE_ENV !== 'test') {
    console.error(`[Error ${statusCode}] ${req.method} ${req.originalUrl}:`, err.message);
  }

  res.status(statusCode).json({
    success: false,
    status: 'error',
    message: safeMessage,
  });
}
