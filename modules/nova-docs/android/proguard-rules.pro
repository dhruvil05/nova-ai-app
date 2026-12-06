# Rules applied to the app's release build (R8), shipped with this module.

# PdfBox-Android can decode JPEG 2000 images with an optional library
# (com.gemalto.jp2) that Nova doesn't include; Nova only reads text, so
# the missing class is never used.
-dontwarn com.gemalto.jp2.**

# PdfBox looks up some classes by name (fonts, filters, encodings), so
# shrinking must leave it whole.
-keep class com.tom_roush.pdfbox.** { *; }
-keep class com.tom_roush.fontbox.** { *; }
-keep class com.tom_roush.harmony.** { *; }
