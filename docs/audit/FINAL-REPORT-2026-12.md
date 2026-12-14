# Security audit: 2 findings

- Findings 2 (critical 0, high 0, medium 2, low 0). Primitives 0. Facts for the owners 0. Refuted and not security 2.
- Commit `1273bff1c7dd97040b726b44fb3e23572c46718b`. Model not recorded. Skill `c3fabeac6af8`.
- Steps: unit review (4 of 4 units); second check; cross-unit pass; variant search.
- Not run: cross-unit pass, round 2; lifecycle pass; entry-point pass; history lens; dependency reachability; dependency parsers; dependency check.
- Ran, nothing to do (the script wrote no prompt): chain step (0 primitives; the chain step needs 2).
- Lenses: companion sections in 4 of 4 unit packets; stated invariants: 1 in round 1.
- Location check against the checkout: 2 ok, 0 soft, 0 bad.
- Each finding is a source claim of a model; the second check is a model too. Read the code at the cited line before you act.
- For important code, run the audit again into another directory and merge: `final-report.cjs --out <this dir> --also <other dir>`.

## Findings

### 1. Dev static server path traversal: unauthenticated arbitrary file read

medium · confidence high · second check: confirmed · `server.cjs:39` · unit review · F-9c615e1a16

- Attacker: Unauthenticated network peer that can reach TCP 3000 on the machine running \`npm run dev\`; controls the raw HTTP request target \(path\).
- Path: Attacker sends \`GET /../../../../etc/passwd\` over a raw TCP client \(inferred step: Node's http parser does not normalize the request target, so \`..\` segments survive verbatim into req.url\) -&gt; server.cjs:37-39 \`path.join\(\_\_dirname, req.url.split\('?'\)\[0\]\)\` joins and normalizes the \`..\` segments with no containment check -&gt; server.cjs:44 \`fs.readFile\(filePath\)\` reads the file -&gt; server.cjs:56-57 returns its bytes. server.cjs:62 \`server.listen\(PORT\)\` binds all interfaces, and the wildcard CORS header at server.cjs:26 lets any web origin read the responses.
- Missing control: No check that the resolved path stays inside \_\_dirname \(no resolve-and-prefix containment, no rejection of \`..\` segments\), and no authentication or loopback binding on the listener.
- Impact: An unauthenticated attacker reads any file the dev process can access on the developer's machine: project sources, .git history, SSH keys, environment/credential files, limited only by what the server runs with and whether the port is network-reachable.
- Fix: Contain the resolved path before reading, e.g. \`const root = path.resolve\(\_\_dirname\); const full = path.resolve\(root, '.' + path.posix.normalize\(req.url.split\('?'\)\[0\]\)\); if \(\!full.startsWith\(root + path.sep\)\) { res.writeHead\(403\); res.end\(\); return; }\`; also bind the listener to 127.0.0.1 and drop the wildcard CORS header. Apply the same change to the byte-identical duplicate server.js.
- Second check: confirmed. The traversal is real end-to-end \(raw req.url -&gt; path.join normalization -&gt; fs.readFile -&gt; 200 response\) with no auth and an all-interfaces bind; it is kept at medium rather than high because the exposure exists only during development on the developer's own machine and is not shipped in the WGT \(scripts/build-tizen.js:46-47 copies only css/src/views/assets/config.xml/index.html\). (`server.cjs:37-39, server.cjs:44, server.cjs:56-57, server.cjs:62, package.json:8`) Gain: Reading any file on the developer's machine outside the project directory \(\~/.ssh keys, .git history, /etc, credential files\): Node passes the raw request target through in req.url without normalizing dot segments, and path.join\(\_\_dirname, req.url.split\('?'\)\[0\]\) normalizes \`..\` segments out of \_\_dirname with no containment check, then fs.readFile returns the bytes.. Blast radius: other-users.

### 2. Byte-identical duplicate of the dev static server \(server.js\): unauthenticated path traversal, no containment, wildcard CORS, all-interfaces bind

medium · confidence high · second check: confirmed · `server.js:39` · variant search · X-cdbfff31c9

- Attacker: Unauthenticated network peer that can reach TCP 3000 on the machine running \`node server.js\` \(docs/DEVELOPMENT.md:23 documents server.js as the file \`npm run dev\` starts, though package.json:8 actually runs server.cjs\); controls the raw HTTP request target.
- Path: Attacker sends \`GET /../../../../etc/passwd\` over a raw TCP client \(inferred step: Node's http parser passes the raw request target through in req.url without normalizing dot segments\) -&gt; server.js:37-39 \`path.join\(\_\_dirname, req.url.split\('?'\)\[0\]\)\` joins and normalizes the \`..\` segments with no containment check -&gt; server.js:44 \`fs.readFile\(filePath\)\` reads the file -&gt; server.js:56-57 returns its bytes. server.js:62 \`server.listen\(PORT\)\` binds all interfaces; server.js:26 wildcard CORS header lets any web origin read the responses.
- Missing control: No check that the resolved path stays inside \_\_dirname \(no resolve-and-prefix containment, no rejection of \`..\` segments\), and no authentication or loopback binding on the listener — identical to server.cjs:37-39. The findings index carries no finding for this file, so this copy of the defect is untracked.
- Impact: An unauthenticated attacker reads any file the dev process can access on the developer's machine: project sources, .git history, SSH keys, environment/credential files. Exposure exists only while a developer runs the server and the file is not shipped in the WGT \(scripts/build-tizen.js:46-47 copies only css/src/views/assets/config.xml/index.html\), hence medium.
- Fix: Same change as F-9c615e1a16: resolve the requested path and reject anything outside the resolved project root before fs.readFile; bind the listener to 127.0.0.1; drop the wildcard CORS header. Simplest durable fix: delete server.js \(nothing requires it; package.json:8 runs server.cjs\) or replace it with a re-export of server.cjs so only one copy of the server exists; correct docs/DEVELOPMENT.md:23 which names the wrong file.
- Second check: confirmed. Every step of the stated path is in the file: server.js:37-39 joins the raw request target onto \_\_dirname with no resolve-and-prefix containment, so \`GET /../../../../etc/passwd\` escapes the root; server.js:62 binds all interfaces and server.js:26 sends wildcard CORS. The file is byte-identical to server.cjs, which \`npm run dev\` actually runs, so the defect pattern is live in the dev workflow; for this copy the precondition that a developer must invoke the orphaned file manually is what keeps severity at medium rather than high. (`server.js:37-39 (path.join of req.url with no containment), server.js:44 and 56-57 (fs.readFile returns the bytes), server.js:26 (wildcard CORS), server.js:62 (listen on all interfaces); package.json:`) Gain: Read of any file the dev process can access \(project sources, .git history, SSH keys, credential files\) by sending dot-segment traversal in the request target: path.join\(\_\_dirname, req.url.split\('?'\)\[0\]\) at server.js:37-39 normalizes \`..\` segments with no containment check, and server.js:44,56-57 returns the bytes. Wildcard CORS \(server.js:26\) additionally lets any web origin read whatever the listener serves.. Blast radius: other-users.

## Refuted and not security

The second check refuted each of these, or found no security effect. The checker is a model too: read the reason before you close one.

- F-abed93ff30: Portal base URL is whatever the remote cc\_info config says — no host allow-list, so a controlled resolver redirects every user's credentials to an attacker host. refuted: Trust in the remote config server is the documented, intended design \(faithful port of the original APK's cc\_info dispatch\), the code follows that server by design, and the party that could exploit the finding already holds the full result; the missing host allow-list is not a control this code coul (`src/api/PortalResolver.js:33-34, docs/AUTH_PROTOCOL.md:9-18, docs/AUTH_PROTOCOL.md:169-173, src/auth/AuthManager.js:126, src/api/PortalClient.js:41-47`)
- F-a71f501251: Session tokens stored in plaintext localStorage: saveSecure\(\)'s 'secure' Tizen branch is unreachable, so the localStorage fallback holds auth tokens with no pro. not-security: The behaviour is real \(tokens are serialized into plaintext localStorage under the 'xupersamsung\_' prefix, and the keymanager branch is likely unreachable since tizen.keymanager is not part of the public Tizen web API\), but it has no security effect: every attacker who could read that storage alread (`src/storage/StorageManager.js:59-74, src/auth/AuthManager.js:118-137, config.xml:18`)

## Sources

- report/findings.json
- report/cross-unit.json
- report/variants/cross-unit.json

<sub>Automated review. It does not replace human review.</sub>
