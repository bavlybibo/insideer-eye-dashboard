# Windows Agent runtime prerequisites

The exact unsigned AMD64 executable SHA-256 is **1ca6358c8e44e72597e4963e6b7c7a92880b6be9846652b16ae931a2d0740fcd**. Static PE inspection found VCRUNTIME140.dll and Universal CRT API-set imports, alongside Windows system libraries. The import inventory is [recorded here](agent-runtime-imports.json). This is not full recursive DLL or clean-machine execution qualification.

Install the supported **Microsoft Visual C++ v14 x64 Redistributable** through the authorized Windows administration workflow. Its version must meet or exceed the MSVC build-tool version used for the application. Microsoft maintains the current packages and OS requirements in [the official supported-download documentation](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist/). The redistributable is not bundled or installed automatically by this preview; do not download loose DLL replacements.

Windows10/11 x64 are engineering targets, not a fully executed OS support matrix. PowerShell7 is required for the package scripts. Building from source additionally needs pinned Rust1.97.1 and the MSVC/Windows SDK build environment. The endpoint payload does not require Node, npm or PostgreSQL. Administrator authority is needed for actual service registration/installation and system runtime installation.

If validate-config cannot start with missing-DLL/loader status, resolve the documented runtime prerequisite first. Do not bypass signature, ACL, DPAPI or production transport checks. The installer invokes native configuration validation before installed-state mutation; actual SCM acceptance remains pending.
