# ForTwo

A mobile-friendly availability poll for two people. Includes themed invitations, optional guest notes, and private host controls.

The public web service serves the interface and relays only validated poll API routes to the configured persistent backend. No invitation data is stored in this repository or on the web service's ephemeral disk. Configure `POLL_API_ORIGIN` in the hosting environment to the HTTPS origin of the existing, compatible poll service.

Run with `npm start`; set the `PORT` and `POLL_API_ORIGIN` environment variables. Run `npm test` for the local relay and static-file checks. The service also provides a health endpoint at /healthz.
