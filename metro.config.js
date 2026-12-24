// Metro config: Expo defaults plus Uniwind, as OpenBot's mobile app sets it up.
const { getDefaultConfig } = require("expo/metro-config");
const { withUniwindConfig } = require("uniwind/metro");

const config = getDefaultConfig(__dirname);
// No inline requires: react-native-gesture-handler sets its module id from native code when its
// TurboModule first loads, and GestureHandlerRootView needs that id on its first render.

module.exports = withUniwindConfig(config, {
  cssEntryFile: "./global.css",
  dtsFile: "./src/uniwind-types.d.ts",
});
