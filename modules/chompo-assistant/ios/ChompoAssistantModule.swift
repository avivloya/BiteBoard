import ExpoModulesCore

// The app's side of Siri (see plugins/voice-assistant/ChompoIntents.swift).
// Siri leaves the screen to open in UserDefaults and posts a notification; the app picks it up here.
// The app also saves today's calories here so Siri can answer "how many calories do I have left" without opening.
public class ChompoAssistantModule: Module {
  static let pendingKey = "chompo.assistant.pending"
  static let todayKey = "chompo.assistant.today"
  private var observer: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    Name("ChompoAssistant")
    Events("onRequest")

    Function("takePending") { () -> String? in
      let d = UserDefaults.standard
      guard let path = d.string(forKey: Self.pendingKey) else { return nil }
      d.removeObject(forKey: Self.pendingKey)
      return path
    }

    Function("setToday") { (eaten: Double, goal: Double, at: Double) in
      UserDefaults.standard.set(["eaten": eaten, "goal": goal, "at": at], forKey: Self.todayKey)
    }

    OnStartObserving {
      self.observer = NotificationCenter.default.addObserver(
        forName: Notification.Name("ChompoAssistantRequest"), object: nil, queue: .main
      ) { [weak self] _ in
        self?.sendEvent("onRequest", [:])
      }
    }

    OnStopObserving {
      if let observer = self.observer { NotificationCenter.default.removeObserver(observer) }
      self.observer = nil
    }
  }
}
