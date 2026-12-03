# fix(workflow): declare the success data of the 12 workflow-platform actions (12-06 expiry)

The output-schema allowlist holds 12 waivers that expire on 2026-12-06: 11 `exarchos_workflow` actions and `exarchos_sync now`. The ratchet guard refuses a later date, so CI turns red on 2026-12-07. Each action now declares the real shape of its success `data`. For `get`, Reed chose option G3 on 2026-10-23.
