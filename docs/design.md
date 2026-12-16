# Design decisions

**Who chooses the evidence?** The Worker fetches the public homepage and up to four related same-origin pages. Workers AI sees an index with previews. It chooses a page by index or searches for a literal phrase through a native function call. The Worker validates the arguments and runs the tool locally. An empty result permits one more choice. If no tool succeeds, all available excerpts go to the draft step. A 15-minute cache reuses only the selected page indexes and tool name for identical public evidence and planner inputs. This saves repeated planning calls. It does not cache private drafts or model prompt tokens.

**Why check quotations?** A fluent draft can invent a service. The Worker checks the phrase against a single selected excerpt and the question, tries another model on failure and finally offers a labelled template. A rep still checks context. The trace shows the source links and whether the choice was cached.

**Who can send?** The browser checks the exact approved recipient, subject and body. Direct delivery authenticates the workspace and checks its current revision before reserving a random approval ID in D1. Concurrent requests share a unique constraint. The Worker cannot inspect the encrypted approval. Gmail receives its access token directly from the browser. A failed acknowledgement can leave a reservation consumed, so check Sent before approving again. Scheduled delivery uses a paired private sender. Manual Gmail compose leaves delivery under the user's control.

**How are records protected?** The browser derives keys from a passphrase using PBKDF2. AES-GCM protects the workspace and binds its revision. D1 stores ciphertext and a verifier. Losing the passphrase loses access. Unlocked browser sessions and exported files still need protection.

**Why Workers?** One deployment serves the React app, research API and integrations, with bindings for D1 and Workers AI. The free allowances constrain request volume. The separate FastAPI and SQLite app provides a simpler local workflow with simulated research. It shares the scoring rules.
