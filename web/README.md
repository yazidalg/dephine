# web/ (lane B)

Status page: live verdicts, band expiry and recent `band` events from the testnet
guard. Static, no build. Every value is read in the browser by simulating
`get_band` and `check`, and by `getEvents` on the Soroban RPC; nothing is signed.

```bash
python3 -m http.server 8000 -d web   # then open http://localhost:8000
```

It must be served over HTTP (ES modules do not load from `file://`). The
stellar-sdk bundle comes from jsDelivr, pinned to 17.4.0 with a subresource
integrity hash. Contract ids are in `status.js` (`CONFIG`), copied from the
deployment of record in `docs/DEPLOYMENTS.md`; update them after a redeploy.
