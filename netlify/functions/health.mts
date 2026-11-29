export default async () => {
  return Response.json({
    status: 'ok',
    service: 'vachan-spoken-contracts',
    runtime: 'netlify-functions',
    timestamp: new Date().toISOString(),
  });
};

export const config = {
  path: '/api/health',
};
