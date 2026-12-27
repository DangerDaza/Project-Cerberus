# OpenSSL 3.5.10 for Windows

`libssl-3-x64.dll` and `libcrypto-3-x64.dll`, unchanged and made from OpenSSL's
own source by `.github/workflows/openssl-windows.yml`. LadybugDB, which
Cerberus keeps its worlds in, needs both on Windows, and Windows does not come
with them. Nothing else uses them, and other systems never touch them.

OpenSSL is under the Apache License 2.0, in `LICENSE.txt`.

To move to a newer version: change the tag and the commit in that workflow,
run it, and put the three files it hands out here.
