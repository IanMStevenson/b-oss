# R8 rules for the release build. Capacitor and the libraries ship their own consumer rules (the
# Capacitor ones cover this app's @CapacitorPlugin classes); add rules here only for what a release
# build shows is missing, and keep them narrow.

# Keep line numbers so crash reports can be read. Play de-obfuscates names with the mapping file
# inside the bundle.
-keepattributes SourceFile,LineNumberTable
