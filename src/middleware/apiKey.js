function rejectUnauthorized(res, message) {
  return res.status(401).json({
    status: 'error',
    message
  });
}

function requireHeaderKey({ envName, headerName, label }) {
  return function validateHeaderKey(req, res, next) {
    const configuredKey = process.env[envName];

    if (!configuredKey) {
      return next();
    }

    const requestKey = req.get(headerName);

    if (requestKey !== configuredKey) {
      return rejectUnauthorized(res, `${label} invalida o ausente`);
    }

    return next();
  };
}

const requireTelemetryApiKey = requireHeaderKey({
  envName: 'API_KEY',
  headerName: 'x-api-key',
  label: 'API key'
});

const requireDashboardKey = requireHeaderKey({
  envName: 'DASHBOARD_API_KEY',
  headerName: 'x-dashboard-key',
  label: 'Dashboard key'
});

module.exports = {
  requireDashboardKey,
  requireTelemetryApiKey
};
