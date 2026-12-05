// Siri, Spotlight and the Shortcuts app for Chompo (iPhone).
// "Hey Siri, log a banana in Chompo", "Hey Siri, how many calories do I have left in Chompo",
// "Hey Siri, snap my meal in Chompo".
// This file is copied into the iOS app by plugins/voice-assistant/index.js when the app is built.
// The app reads requests through the ChompoAssistant module (modules/chompo-assistant).
import AppIntents
import Foundation

enum ChompoAssistantBridge {
  static let pendingKey = "chompo.assistant.pending"
  static let todayKey = "chompo.assistant.today"

  /// Leaves a screen for the app to open, then tells the app (if it is already running) to look.
  static func open(_ path: String) {
    UserDefaults.standard.set(path, forKey: pendingKey)
    NotificationCenter.default.post(name: Notification.Name("ChompoAssistantRequest"), object: nil)
  }

  static func logPath(_ food: String) -> String {
    var c = URLComponents()
    c.path = "/voice-log"
    c.queryItems = [URLQueryItem(name: "say", value: food), URLQueryItem(name: "auto", value: "1")]
    return c.string ?? "/voice-log"
  }

  static func number(_ n: Double) -> String {
    let f = NumberFormatter()
    f.numberStyle = .decimal
    f.maximumFractionDigits = 0
    return f.string(from: NSNumber(value: n.rounded())) ?? String(Int(n.rounded()))
  }
}

/// Common foods Siri understands right inside the sentence ("log a banana in Chompo").
/// Anything else works too: say "log food in Chompo" and Siri asks what you ate.
enum FoodName: String, AppEnum {
  case banana = "banana"
  case bananas = "bananas"
  case apple = "apple"
  case apples = "apples"
  case orange = "orange"
  case oranges = "oranges"
  case grapes = "grapes"
  case strawberries = "strawberries"
  case strawberry = "strawberry"
  case blueberries = "blueberries"
  case blueberry = "blueberry"
  case avocado = "avocado"
  case egg = "egg"
  case eggs = "eggs"
  case boiledEgg = "boiled egg"
  case hardBoiledEgg = "hard boiled egg"
  case scrambledEggs = "scrambled eggs"
  case toast = "toast"
  case sliceOfToast = "slice of toast"
  case bagel = "bagel"
  case oatmeal = "oatmeal"
  case porridge = "porridge"
  case oats = "oats"
  case cereal = "cereal"
  case bowlOfCereal = "bowl of cereal"
  case granola = "granola"
  case greekYogurt = "greek yogurt"
  case yogurt = "yogurt"
  case yoghurt = "yoghurt"
  case proteinShake = "protein shake"
  case shake = "shake"
  case proteinBar = "protein bar"
  case smoothie = "smoothie"
  case coffee = "coffee"
  case blackCoffee = "black coffee"
  case latte = "latte"
  case cappuccino = "cappuccino"
  case tea = "tea"
  case orangeJuice = "orange juice"
  case milk = "milk"
  case glassOfMilk = "glass of milk"
  case soda = "soda"
  case coke = "coke"
  case dietCoke = "diet coke"
  case beer = "beer"
  case glassOfWine = "glass of wine"
  case wine = "wine"
  case sandwich = "sandwich"
  case turkeySandwich = "turkey sandwich"
  case peanutButterSandwich = "peanut butter sandwich"
  case salad = "salad"
  case caesarSalad = "caesar salad"
  case chickenBreast = "chicken breast"
  case grilledChicken = "grilled chicken"
  case chicken = "chicken"
  case burger = "burger"
  case hamburger = "hamburger"
  case cheeseburger = "cheeseburger"
  case pizza = "pizza"
  case sliceOfPizza = "slice of pizza"
  case pasta = "pasta"
  case spaghetti = "spaghetti"
  case rice = "rice"
  case bowlOfRice = "bowl of rice"
  case sushi = "sushi"
  case burrito = "burrito"
  case tacos = "tacos"
  case taco = "taco"
  case soup = "soup"
  case steak = "steak"
  case salmon = "salmon"
  case tuna = "tuna"
  case fries = "fries"
  case frenchFries = "french fries"
  case chips = "chips"
  case potatoChips = "potato chips"
  case popcorn = "popcorn"
  case nuts = "nuts"
  case almonds = "almonds"
  case peanutButter = "peanut butter"
  case cheese = "cheese"
  case sliceOfCheese = "slice of cheese"
  case crackers = "crackers"
  case hummus = "hummus"
  case cookie = "cookie"
  case cookies = "cookies"
  case donut = "donut"
  case doughnut = "doughnut"
  case muffin = "muffin"
  case croissant = "croissant"
  case pancakes = "pancakes"
  case pancake = "pancake"
  case waffles = "waffles"
  case waffle = "waffle"
  case chocolate = "chocolate"
  case chocolateBar = "chocolate bar"
  case iceCream = "ice cream"
  case cake = "cake"
  case sliceOfCake = "slice of cake"
  case granolaBar = "granola bar"
  case riceCakes = "rice cakes"
  case riceCake = "rice cake"
  case carrots = "carrots"
  case babyCarrots = "baby carrots"
  case cucumber = "cucumber"
  case broccoli = "broccoli"
  case potato = "potato"
  case bakedPotato = "baked potato"
  case sweetPotato = "sweet potato"
  case noodles = "noodles"
  case ramen = "ramen"
  case hotDog = "hot dog"
  case chickenNuggets = "chicken nuggets"
  case nuggets = "nuggets"
  case quesadilla = "quesadilla"
  case omelette = "omelette"
  case omelet = "omelet"
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Food"
  static let caseDisplayRepresentations: [FoodName: DisplayRepresentation] = [
    .banana: "banana",
    .bananas: "bananas",
    .apple: "apple",
    .apples: "apples",
    .orange: "orange",
    .oranges: "oranges",
    .grapes: "grapes",
    .strawberries: "strawberries",
    .strawberry: "strawberry",
    .blueberries: "blueberries",
    .blueberry: "blueberry",
    .avocado: "avocado",
    .egg: "egg",
    .eggs: "eggs",
    .boiledEgg: "boiled egg",
    .hardBoiledEgg: "hard boiled egg",
    .scrambledEggs: "scrambled eggs",
    .toast: "toast",
    .sliceOfToast: "slice of toast",
    .bagel: "bagel",
    .oatmeal: "oatmeal",
    .porridge: "porridge",
    .oats: "oats",
    .cereal: "cereal",
    .bowlOfCereal: "bowl of cereal",
    .granola: "granola",
    .greekYogurt: "greek yogurt",
    .yogurt: "yogurt",
    .yoghurt: "yoghurt",
    .proteinShake: "protein shake",
    .shake: "shake",
    .proteinBar: "protein bar",
    .smoothie: "smoothie",
    .coffee: "coffee",
    .blackCoffee: "black coffee",
    .latte: "latte",
    .cappuccino: "cappuccino",
    .tea: "tea",
    .orangeJuice: "orange juice",
    .milk: "milk",
    .glassOfMilk: "glass of milk",
    .soda: "soda",
    .coke: "coke",
    .dietCoke: "diet coke",
    .beer: "beer",
    .glassOfWine: "glass of wine",
    .wine: "wine",
    .sandwich: "sandwich",
    .turkeySandwich: "turkey sandwich",
    .peanutButterSandwich: "peanut butter sandwich",
    .salad: "salad",
    .caesarSalad: "caesar salad",
    .chickenBreast: "chicken breast",
    .grilledChicken: "grilled chicken",
    .chicken: "chicken",
    .burger: "burger",
    .hamburger: "hamburger",
    .cheeseburger: "cheeseburger",
    .pizza: "pizza",
    .sliceOfPizza: "slice of pizza",
    .pasta: "pasta",
    .spaghetti: "spaghetti",
    .rice: "rice",
    .bowlOfRice: "bowl of rice",
    .sushi: "sushi",
    .burrito: "burrito",
    .tacos: "tacos",
    .taco: "taco",
    .soup: "soup",
    .steak: "steak",
    .salmon: "salmon",
    .tuna: "tuna",
    .fries: "fries",
    .frenchFries: "french fries",
    .chips: "chips",
    .potatoChips: "potato chips",
    .popcorn: "popcorn",
    .nuts: "nuts",
    .almonds: "almonds",
    .peanutButter: "peanut butter",
    .cheese: "cheese",
    .sliceOfCheese: "slice of cheese",
    .crackers: "crackers",
    .hummus: "hummus",
    .cookie: "cookie",
    .cookies: "cookies",
    .donut: "donut",
    .doughnut: "doughnut",
    .muffin: "muffin",
    .croissant: "croissant",
    .pancakes: "pancakes",
    .pancake: "pancake",
    .waffles: "waffles",
    .waffle: "waffle",
    .chocolate: "chocolate",
    .chocolateBar: "chocolate bar",
    .iceCream: "ice cream",
    .cake: "cake",
    .sliceOfCake: "slice of cake",
    .granolaBar: "granola bar",
    .riceCakes: "rice cakes",
    .riceCake: "rice cake",
    .carrots: "carrots",
    .babyCarrots: "baby carrots",
    .cucumber: "cucumber",
    .broccoli: "broccoli",
    .potato: "potato",
    .bakedPotato: "baked potato",
    .sweetPotato: "sweet potato",
    .noodles: "noodles",
    .ramen: "ramen",
    .hotDog: "hot dog",
    .chickenNuggets: "chicken nuggets",
    .nuggets: "nuggets",
    .quesadilla: "quesadilla",
    .omelette: "omelette",
    .omelet: "omelet",  ]
}

struct LogCommonFoodIntent: AppIntent {
  static let title: LocalizedStringResource = "Log a common food"
  static let description = IntentDescription("Logs a food in Chompo and works out its calories.")
  static let openAppWhenRun: Bool = true

  @Parameter(title: "Food")
  var food: FoodName

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    let name = food.rawValue
    ChompoAssistantBridge.open(ChompoAssistantBridge.logPath(name))
    return .result(dialog: "Logging \(name) in Chompo.")
  }
}

struct LogFoodIntent: AppIntent {
  static let title: LocalizedStringResource = "Log food"
  static let description = IntentDescription("Say what you ate, like \"two eggs on toast and a latte\", and Chompo logs it with the calories.")
  static let openAppWhenRun: Bool = true

  @Parameter(title: "Food", requestValueDialog: "What did you eat?")
  var food: String

  @MainActor
  func perform() async throws -> some IntentResult & ProvidesDialog {
    let what = food.trimmingCharacters(in: .whitespacesAndNewlines)
    ChompoAssistantBridge.open(what.isEmpty ? "/voice-log" : ChompoAssistantBridge.logPath(what))
    return .result(dialog: what.isEmpty ? "Tell Chompo what you ate." : "Logging \(what) in Chompo.")
  }
}

/// Answers out loud without opening the app, from the numbers the app saved the last time it was open.
struct CaloriesLeftIntent: AppIntent {
  static let title: LocalizedStringResource = "Calories left today"
  static let description = IntentDescription("Tells you how many calories you have left today.")

  func perform() async throws -> some IntentResult & ProvidesDialog {
    guard let d = UserDefaults.standard.dictionary(forKey: ChompoAssistantBridge.todayKey),
          let goal = d["goal"] as? Double, goal > 0 else {
      return .result(dialog: "Open Chompo and set your daily goal first, then ask me again.")
    }
    let at = (d["at"] as? Double).map { Date(timeIntervalSince1970: $0 / 1000) } ?? .distantPast
    let eaten = Calendar.current.isDateInToday(at) ? (d["eaten"] as? Double ?? 0) : 0
    let left = goal - eaten
    let n = ChompoAssistantBridge.number
    if left >= 0 {
      return .result(dialog: "You have \(n(left)) calories left today. You've eaten \(n(eaten)) of \(n(goal)).")
    }
    return .result(dialog: "You're \(n(-left)) calories over today. You've eaten \(n(eaten)) of \(n(goal)).")
  }
}

struct SnapMealIntent: AppIntent {
  static let title: LocalizedStringResource = "Snap a meal"
  static let description = IntentDescription("Opens the Chompo camera to snap your plate.")
  static let openAppWhenRun: Bool = true

  @MainActor
  func perform() async throws -> some IntentResult {
    ChompoAssistantBridge.open("/snap")
    return .result()
  }
}

struct WhatToEatIntent: AppIntent {
  static let title: LocalizedStringResource = "What should I eat"
  static let description = IntentDescription("Asks Bitey for meal ideas that fit your calories left.")
  static let openAppWhenRun: Bool = true

  @MainActor
  func perform() async throws -> some IntentResult {
    ChompoAssistantBridge.open("/coach")
    return .result()
  }
}

struct ChompoShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: LogCommonFoodIntent(),
      phrases: [
        "Log \(\.$food) in \(.applicationName)",
        "Log a \(\.$food) in \(.applicationName)",
        "Log an \(\.$food) in \(.applicationName)",
        "Add \(\.$food) to \(.applicationName)",
      ]
    )
    AppShortcut(
      intent: LogFoodIntent(),
      phrases: [
        "Log food in \(.applicationName)",
        "Log a meal in \(.applicationName)",
        "Log what I ate in \(.applicationName)",
        "Add food to \(.applicationName)",
        "\(.applicationName) log food",
      ]
    )
    AppShortcut(
      intent: CaloriesLeftIntent(),
      phrases: [
        "How many calories do I have left in \(.applicationName)",
        "How many calories left in \(.applicationName)",
        "Calories left in \(.applicationName)",
        "How am I doing in \(.applicationName)",
      ]
    )
    AppShortcut(
      intent: SnapMealIntent(),
      phrases: [
        "Snap my meal in \(.applicationName)",
        "Snap a meal in \(.applicationName)",
        "Open \(.applicationName) camera",
        "Snap in \(.applicationName)",
      ]
    )
    AppShortcut(
      intent: WhatToEatIntent(),
      phrases: [
        "What should I eat in \(.applicationName)",
        "Ask \(.applicationName) what to eat",
      ]
    )
  }
}
