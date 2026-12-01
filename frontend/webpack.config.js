const fs = require("fs");
const path = require("path");
const webpack = require("webpack");
const { merge: webpackMerge } = require("webpack-merge");
const baseConfig = require("@splunk/webpack-configs/base.config").default;

const DEBUG = process.env.NODE_ENV !== "production";
const pages = path.join(__dirname, "src", "pages");

// One bundle per folder in src/pages, loaded by the view of the same name (appserver/templates/page.html).
module.exports = webpackMerge(baseConfig, {
  entry: Object.fromEntries(
    fs
      .readdirSync(pages, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => [entry.name, path.join(pages, entry.name)]),
  ),
  output: {
    path: path.join(__dirname, "..", "app", "appserver", "static", "pages"),
    filename: "[name].js",
    clean: true,
  },
  plugins: [new webpack.optimize.LimitChunkCountPlugin({ maxChunks: 1 })],
  devtool: DEBUG ? "eval-source-map" : false,
});
