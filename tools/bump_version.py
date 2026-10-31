with open("app/build.gradle.kts", "r", encoding="utf-8") as f:
    text = f.read()

text = text.replace("versionCode = 16", "versionCode = 17")
text = text.replace('versionName = "1.10.3"', 'versionName = "1.10.4"')

with open("app/build.gradle.kts", "w", encoding="utf-8") as f:
    f.write(text)

print("Bumped app version to 1.10.4 (versionCode 17)")
