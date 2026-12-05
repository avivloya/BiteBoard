// Siri for Chompo (iPhone): copies ChompoIntents.swift into the iOS app and adds it to the Xcode project,
// so "Hey Siri, log a banana in Chompo" and the other phrases work as soon as the app is installed.
// Google Assistant (Android) lives in ../with-app-shortcuts.js.
const fs = require('fs');
const path = require('path');
const { withXcodeProject, IOSConfig } = require('expo/config-plugins');

const FILE = 'ChompoIntents.swift';

module.exports = function withVoiceAssistant(config) {
  return withXcodeProject(config, (c) => {
    const project = c.modResults;
    const name = IOSConfig.XcodeUtils.getProjectName(c.modRequest.projectRoot);
    const dest = path.join(c.modRequest.platformProjectRoot, name, FILE);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(__dirname, FILE), dest);
    if (!project.hasFile(`${name}/${FILE}`)) {
      IOSConfig.XcodeUtils.addBuildSourceFileToGroup({ filepath: `${name}/${FILE}`, groupName: name, project });
    }
    return c;
  });
};
