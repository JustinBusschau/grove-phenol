# Free hosting options for the MVP test phase

Status: evaluation completed 2026-11-30. No live hosting settings were changed.

## Decision

Keep the current Neon Free + Render Free + Cloudflare Pages setup for **internal MVP build and testing**. Cold starts are an accepted test-phase limitation, not a blocker to feature work.

Paid always-on hosting is deferred to the clinician-pilot/public-release decision. At that point there are two choices:

1. Accept the free-tier limitations with explicit sign-off, or
2. Move to a host that keeps one API process warm.

If a genuinely always-on free API is mandatory before the pilot, Oracle Cloud's Always Free Ampere VM is the only option found that meets it, but it trades managed deployment for VM operations. Koyeb's free web service is a lower-effort preview alternative with a longer idle period, but it still scales to zero and is not always-on.

Hosting and workflow exposure are separate decisions. The Render blueprint sets `ENABLE_WORKFLOW_ROUTES` to `true` from 2026-12-10 for internal MVP testing, with the Render Free cold-start limitation accepted and explicit human approval. The managed backup/restore rehearsal and the post-exposure write-path smoke tests remain open, so the production database should not hold real patient information.

## Options assessed

| Host                                                        | Free and always-on?                                                                                                                                                                                                           | Fit with this repo                                                                       | Main trade-off                                                                                                                                                                |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Render Free (current)                                       | No. Free web services sleep after 15 idle minutes.                                                                                                                                                                            | Already deployed; Docker API, health checks and `render.yaml` work.                      | Cold first request; unsuitable for an unattended clinical pilot. Good enough for internal testing if testers know to retry once.                                              |
| Koyeb free web service                                      | No. One free instance per organisation, 512 MB RAM / 0.1 vCPU / 2 GB SSD; it scales to zero after 1 hour and the idle period cannot be changed or disabled.                                                                   | Official NestJS deploy docs exist; Neon integration documented.                          | Longer idle window than Render, but still a cold start, very small instance, and a card is required for signup. Migration effort for a preview environment only.              |
| Google Cloud Run                                            | No. Request-based free tier covers 180,000 vCPU-seconds, 360,000 GiB-seconds and 2 million requests per month; instances scale to zero. Minimum instances are billed, so there is no free always-on option.                   | Container-native; generous quota; managed deployment.                                    | Requires a GCP billing account; Cloud Build/Artifact Registry costs are separate. Multiple instances would invalidate the current in-memory rate limiter. Cold starts remain. |
| Fly.io Free plan                                            | No in practice. $1 one-time credit lasts 7 days without a card; with a card the plan provides $5 of usage per month, which can keep a small machine running but is a paid-card arrangement. Up to 3 non-performance machines. | Docker-native and supports a single-machine deploy with `--ha=false`.                    | Not a durable free tier; the $5 allowance is effectively a small monthly subsidy. Moving to Pay As You Go bills the whole month.                                              |
| Oracle Cloud Always Free                                    | Yes. Ampere A1 gives 2 OCPUs / 12 GB within 1,500 OCPU-hours and 9,000 GB-hours per month; two 1 GB AMD micro VMs and 200 GB block storage are also available.                                                                | Can run the API container directly on an ARM VM; Neon remains the managed database.      | Self-managed OS patching, TLS, backups, monitoring and deployment. Oracle may reclaim idle Always Free VMs, and capacity errors are common at signup.                         |
| Serverless functions (Cloudflare Workers, Vercel Functions) | No meaningful advantage. They scale to zero and require adapting or rewriting the NestJS app.                                                                                                                                 | Static web is already on Cloudflare Pages; the API is not Workers-compatible as written. | Rewrite cost without removing cold starts or solving the proxy-trust/rate-limit assumptions. Not recommended for this MVP.                                                    |

## Why keep Render Free for the MVP test phase

- The API is already deployed and verified; there is no migration cost or new credential surface.
- One instance keeps the in-memory rate limiter valid. Koyeb's tiny free instance or Cloud Run concurrency would need a shared store before clinical use.
- The database domain is safety-critical; keeping Neon managed avoids taking on VM database operations.
- Cold starts also exist on Neon's scale-to-zero compute, so an always-on API alone would not remove all first-request latency.

Test-phase mitigation: state in release notes that the first request after idle may take about a minute, and have testers retry once. `/health/live` confirms the API container is up but does not guarantee that Neon is warm.

For a planned session, call the read-only warm-up endpoint before testers start:

```bash
API_URL=https://phenol-api.onrender.com bash scripts/warm-api.sh
```

`GET /health/warm` wakes the API container and runs one `SELECT 1` so Neon is awake too. It is unauthenticated, rate-limited and does not write data or expose connection errors. It can be called manually or from cron shortly before predictable work, such as weekday 09:25 for 09:30 treatments. See [DEPLOYMENT.md](DEPLOYMENT.md) for the cron example and rate-limit semantics. This is a mitigation, not a substitute for the pilot hosting decision: it does not warm caches or guarantee zero first-request latency.

## Pilot gate

Before a clinician pilot or public release, decide explicitly whether to:

- accept free-tier cold starts with recorded clinical/product sign-off; or
- move the API to paid always-on compute, or to the Oracle Always Free VM if the team accepts the operational burden.

In either case, still confirm `TRUST_PROXY_HOPS` for the actual hosting topology, complete the managed Neon backup/restore rehearsal, record workflow-exposure approval, and rerun the post-exposure smoke tests.

## Sources

Checked 2026-11-30:

- [Fly.io Free plan](https://docs.fly.io/about/free-plan)
- [Koyeb pricing FAQ](https://koyeb.com/docs/faqs/pricing) and [Koyeb scale-to-zero](https://koyeb.com/docs/run-and-scale/scale-to-zero)
- [Oracle Cloud Always Free resources](https://docs.oracle.com/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)
- [Google Cloud Run pricing](https://cloud.google.com/run/pricing)
