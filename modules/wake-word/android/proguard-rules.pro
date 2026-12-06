# Rules applied to the app's release build (R8), shipped with this module.

# Porcupine's native library calls back into its Java classes by name
# (for example to throw its exceptions), so they must keep their names.
-keep class ai.picovoice.** { *; }
