# A2D5.5 Frontend Performance and Browser Acceptance

Date: 2026-10-21

## Browser matrix

The exact final image `sha256:eeda5de7b9c1b8fef125e4d4782c93e150efdfa5a503e6fb73d1c835c9837d09` was authenticated and reviewed at 1280x900 for:

`/`, `/alerts`, `/incidents`, `/soc/detections`, `/soc/hunting`, `/soc/entity-graph`, `/agents`, `/endpoint-control`, `/support`, `/soc/exposure`, `/settings`, `/platform-health`.

Result: all 12 rendered the expected workspace heading, 0 console errors/warnings, 0 non-canceled network failures, and 0 horizontal overflow. The truthful Home unavailable state is expected because no connected managed endpoint exists in this qualification scope.

Mobile-width acceptance at 390x844 covered Alerts, Incidents, Endpoint Control and Detection Lab. Effective content width was 375px; every page had `scrollWidth === clientWidth` and 0 console errors/warnings.

## Measured browser signals

| Signal | Observation |
| --- | --- |
| Hard-navigation requests | 47-70 per protected route, including Next static assets and sidebar prefetch |
| Encoded transfer | approximately 31.8-61.6 KiB per measured hard navigation |
| Rendered DOM | 462-756 body descendants across the protected matrix |
| Harness wall time | approximately 0.78-0.81 s including a fixed 650 ms settle window |
| Public login resources | 18 resource entries, approximately 14.9 MiB used JS heap in the sampled renderer |
| Public login main-thread sample | script 22.7 ms, style 4.8 ms, layout 0.6 ms, task 75.4 ms |

The failed network events were `net::ERR_ABORTED` fetches with `canceled=true` during hard navigation/prefetch cancellation. No non-canceled request failed. No duplicate API storm, hidden polling loop or multiplying listener behavior was observed.

## Defects corrected

- Detection Lab dereferenced `detail.rule` when both the selected rule and detail were absent. A typed parser now rejects malformed detail payloads and the empty state no longer crashes.
- Entity Graph, Agents, Incidents, Endpoint Control and Alerts used browser-locale dates at hydration boundaries. They now use the canonical UTC formatter.
- Alerts computed age with `Date.now()` during render. It now uses the server-supplied queue generation timestamp.

Before: Detection Lab error boundary plus React hydration error 418 on affected routes.

After: 0 console errors/warnings across the exact final-image desktop and mobile matrices.

## Bounded memory run

The isolated QA console received 120 liveness/readiness requests over one minute. RSS samples were 146.2, 146.2, 146.4, 146.5, 146.8, 146.5 and 144.9 MiB. PID count remained 11 and CPU samples remained 0.01-0.02%. No monotonic retained-memory pattern was observed.

## Limitations

No artificial CPU/network throttle was available in this browser harness. Responsive and loading/error truth was reviewed, but this is not a full low-end-device benchmark. Large production datasets and multi-hour browser soaks remain P2 environment work.
