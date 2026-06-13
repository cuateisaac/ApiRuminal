function requireApiKey(req, res, next) {
  const configuredKey = process.env.API_KEY;

  if (!configuredKey) {
    return next();
  }

  const requestKey = req.get('x-api-key');

  if (requestKey !== configuredKey) {
    return res.status(401).json({
      status: 'error',
      message: 'API key invalida o ausente'
    });
  }

  next();
}

module.exports = { requireApiKey };
