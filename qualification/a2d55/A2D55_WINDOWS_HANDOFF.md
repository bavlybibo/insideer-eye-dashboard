# A2D5.5 Windows Qualification Handoff

Date: 2026-10-21

The next milestone may begin only on a safe, disposable Windows host. The
qualified pre-Windows source authorities remain Dashboard runtime commit
`f0fba6d0bb94d4e714214ee6d43c083caf20c982`, Dashboard evidence commit
`6a44acf3441757d2e82742c01c58cec79b1768b1`, and Agent commit
`c249e0c26bd844fe71469cbe8d5771584cd7e6b4`.

## Package truth

- `AGENT_PACKAGE_QUALIFIED = NO`
- `AGENT_BINARY_QUALIFIED = NO`
- `WINDOWS_NATIVE_168_168 = NOT_RUN`
- Earlier package or binary hashes do not identify the final `c249` candidate.

## Required Windows work

1. Build the `c249` candidate from fresh source.
2. Record fresh binary and package hashes, a fresh package manifest, and exact source-to-package provenance.
3. Complete elevated native 168/168 qualification.
4. Qualify fresh install, repair, reboot persistence, uninstall/reinstall, update, and rollback.
5. Qualify beta.3 mixed-version and current mixed-version compatibility.
6. Prove native Agent reconnect and native queue recovery.
7. Rebind final-package RustSec and provenance evidence to the exact package identity.

No Dashboard redesign or feature expansion is authorized by this handoff.

## Deferred qualification depth

- Full low-resource CPU and network emulation was not performed.
- Production-scale data validation was not performed.
- Multi-hour browser and Agent soak was not performed.

These are P2 qualification-depth observations, not known P0 or P1 defects.
A2D5.5 is complete; A2D5 remains partial until the Windows package and native
qualification proof exists.
