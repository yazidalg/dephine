---
description: Run the tests, open the page locally and deploy your own copy.
icon: hammer
---

# Build and run yourself

## What you need

* Stellar CLI 30.0.1
* Node 22.12 or later
* Rust with the `wasm32v1-none` target, for the contracts

```bash
cargo install --locked stellar-cli@30.0.1
rustup target add wasm32v1-none
git clone https://github.com/yazidalg/dephine && cd dephine
```

## Run the checks

None of these commands talks to testnet.

```bash
(cd contracts && cargo test && cargo clippy --all-targets -- -D warnings)
(cd publisher && npm ci && npm test && npm run typecheck)
(cd publisher && npm run publish:dry)
node --test "web/test/*.test.js"
```

`publish:dry` turns recorded Keel output into depth readings and submits nothing.

## Open the page locally

```bash
python3 -m http.server 8000 -d web
```

Then open `http://localhost:8000`. There is no build step.

## Deploy your own copy

{% stepper %}
{% step %}
### Deploy the contracts

```bash
cp .env.example .env
./scripts/deploy.sh
```

The script creates and funds two testnet identities, `admin` and `publisher`, then deploys both contracts and sets up the assets.
{% endstep %}

{% step %}
### Publish a first reading

```bash
sed -i.bak "s|^PUBLISHER_SECRET=.*|PUBLISHER_SECRET=$(stellar keys secret publisher)|" .env && rm .env.bak
(cd publisher && npm ci && npm run publish:keel)
```

The secret key is now in `.env`, which git ignores. Do not commit it or share it.
{% endstep %}

{% step %}
### Try it

```bash
./scripts/demo.sh
```
{% endstep %}
{% endstepper %}

{% hint style="warning" %}
Readings expire after an hour, so the publisher has to keep running. The [operations guide](https://github.com/yazidalg/dephine/blob/main/ops/README.md) describes a schedule. Stellar testnet is also reset from time to time, and you have to deploy again after a reset.
{% endhint %}
