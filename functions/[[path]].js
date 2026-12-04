import { handleGatewayRequest } from '../_gateway.js';

export function onRequest(context) {
  return handleGatewayRequest(context.request, context.env, context);
}
