# On-demand availability for MVP sessions

Status: implemented in the repository. No hosting settings, Render API credentials or suspend/resume controls were changed.

## Why this exists

Render Free spins a web service down after 15 minutes without inbound traffic and takes about a minute to wake. Neon compute also scales to zero when idle. Keeping the API awake around the clock uses most of the workspace's 750 Free instance hours each month, so the MVP uses an explicit work window instead.

There is no platform suspend call in this design. Render's existing idle spin-down is the scale-to-zero step. That avoids storing a Render API token and avoids the problem that a suspended service cannot wake itself from an inbound request.

## How a session works

1. Before work, the clinician or admin selects **Start work session** under the login form.
2. The browser calls `POST /availability/wake`. That request wakes the Render API and runs one `SELECT 1` against Neon.
3. The API opens one shared window for the process. The default window is 90 minutes.
4. The browser sends `POST /availability/keepalive` every five minutes while the stored window is active. Each heartbeat runs another `SELECT 1`.
5. Authenticated clinical and administrative requests count as user activity. Heartbeats, health probes and login calls do not.
6. When the window passes, the browser stops sending heartbeats. Render spins the service down after its normal 15 minutes without inbound traffic.
7. If a clinician or admin makes another authenticated request after the window has passed, the API opens a fresh 90-minute window. The system therefore stays available while people are working and only sleeps after a quiet period.

The first click after idle still has Render's approximately one-minute cold start. The wake link is intended to be clicked before clinical work begins, not as a way to remove cold starts entirely.

## Configuration

The API reads these optional environment variables. The defaults match the behaviour above.

| Variable | Default | Purpose |
| --- | --- | --- |
| `WORK_SESSION_KEEPALIVE_MS` | `5400000` | Keepalive window after a wake or renewed activity, 90 minutes. |
| `WORK_SESSION_HEARTBEAT_MS` | `300000` | Browser heartbeat interval, five minutes. |
| `WORK_SESSION_SLEEP_AFTER_MS` | `900000` | Informational Render idle threshold returned to the browser. Render owns the real timeout. |

The values are validated on startup. Invalid values fail fast rather than silently changing availability behaviour. They can be added to `render.yaml` later without code changes, but the defaults are already active.

## API routes

| Route | Auth | Purpose |
| --- | --- | --- |
| `POST /availability/wake` | Public | Warm Neon and start or restart the shared window. |
| `POST /availability/keepalive` | Public | Warm Neon inside an active window, or report that the window has expired. |
| `GET /availability/status` | Public | Read the current shared window without running a database check. |

These routes expose no patient, user or clinical data. They are covered by the existing in-memory rate limiter, like `/health/warm`. Only `/health` and `/health/live` are exempt from rate limiting.

The window lives in the API process memory. A deploy or Render spin-down clears it, which is safe because there is no active process to keep warm at that point.

## What this does not do

- It does not make the API always-on. A paid Render plan would be needed for that.
- It does not remove the first-request cold start after idle.
- It does not call Render's suspend or resume API.
- It does not add fixed-time warm-ups. The helper in `scripts/warm-api.sh` remains available for manual use.
- It does not change the fail-closed workflow-route setting or the human-owned backup gates. Do not enter real patient information until those gates are closed.

## Operational checks

After deployment, open the login page in a browser and select **Start work session** before work. The page shows the time until which the system is active. The first call may take about a minute if Render was asleep. Subsequent calls should be responsive.

If the wake call fails, the page shows the API error. If a heartbeat fails, the provider retries within a minute and keeps the last stored window until it expires. When the window expires, the stored browser state is cleared and no further heartbeats are sent until someone starts a new session.
