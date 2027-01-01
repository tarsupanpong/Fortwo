# ForTwo

A mobile-friendly availability poll for two people. Includes themed invitations, optional guest notes, and private host controls.

The public web service serves the interface and relays only validated poll API routes to the configured persistent backend. No invitation data is stored in this repository or on the web service's ephemeral disk. Configure `POLL_API_ORIGIN` in the hosting environment to the HTTPS origin of the existing, compatible poll service.

Run with `npm start`; set the `PORT` and `POLL_API_ORIGIN` environment variables. Run `npm test` for the local relay and static-file checks. The service also provides a health endpoint at /healthz.

Guests can suggest a different start and end time, even if they have no matching votes. Suggestions are stored with the existing private reply note for backwards compatibility and displayed separately from optional messages on the host dashboard. The existing backend can confirm original poll slots only; the host can copy alternative times to coordinate a revised invitation.

One public invitation URL (/p/:id) works for hosts and guests: saved host credentials identify the creator on the same browser and the backend still authenticates private host APIs. Legacy host URLs are supported and normalize to the public link after authentication. The optional private recovery link restores access on another device; it should never be sent to guests. A host can preview the guest page without sending test votes.

Opening a poll automatically retries transient connection errors with bounded delays. Write requests are never automatically repeated. A previously installed browser can use the cached public app shell if navigation fails; all invitation data is still fetched live, with no private API responses cached.
