import { connect } from "cloudflare:sockets";
import { routeRequest } from "../shared/router.js";

export default {
  async fetch(request, env, ctx) {
    // connect() lets the API send sign-in emails through Gmail over SMTP;
    // WAIT_UNTIL lets push notifications finish after the response is sent.
    return routeRequest(request, { ...env, SMTP_CONNECT: connect, WAIT_UNTIL: ctx?.waitUntil?.bind(ctx) });
  },
};
