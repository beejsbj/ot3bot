// expo-blur needs BlurView from JitPack. Build it from vendor/blurview instead (Apache 2.0), so the
// Android build needs no JitPack, and give Gradle the memory a React Native build wants.
const { withGradleProperties, withProjectBuildGradle, withSettingsGradle } = require("expo/config-plugins");

module.exports = function withVendoredBlurView(config) {
  config = withSettingsGradle(config, (mod) => {
    if (!mod.modResults.contents.includes("':blurview'")) {
      mod.modResults.contents += `\ninclude ':blurview'\nproject(':blurview').projectDir = new File(rootDir, '../vendor/blurview')\n`;
    }
    return mod;
  });
  config = withProjectBuildGradle(config, (mod) => {
    let contents = mod.modResults.contents.replace(/^\s*maven \{ url 'https:\/\/www\.jitpack\.io' \}\s*$/m, "");
    if (!contents.includes("Dimezis:BlurView")) {
      contents += `
allprojects {
  configurations.configureEach {
    resolutionStrategy.dependencySubstitution {
      substitute module('com.github.Dimezis:BlurView') using project(':blurview')
    }
  }
}
`;
    }
    mod.modResults.contents = contents;
    return mod;
  });
  return withGradleProperties(config, (mod) => {
    const set = (key, value) => {
      mod.modResults = mod.modResults.filter((item) => !(item.type === "property" && item.key === key));
      mod.modResults.push({ type: "property", key, value });
    };
    set("org.gradle.jvmargs", "-Xmx6g -XX:MaxMetaspaceSize=1g -Dfile.encoding=UTF-8");
    return mod;
  });
};
