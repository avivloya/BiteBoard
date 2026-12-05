Pod::Spec.new do |s|
  s.name           = 'ChompoAssistant'
  s.version        = '1.0.0'
  s.summary        = 'Lets Siri talk to Chompo'
  s.description    = 'Passes Siri requests (log a food, snap a meal) to the Chompo app and saves today\'s calories for Siri to read out'
  s.license        = 'MIT'
  s.author         = 'Chompo'
  s.homepage       = 'https://github.com/avivloya/BiteBoard'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
