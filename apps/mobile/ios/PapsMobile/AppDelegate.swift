import UIKit
import React
import React_RCTAppDelegate
import ReactAppDependencyProvider

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
  var window: UIWindow?

  var reactNativeDelegate: ReactNativeDelegate?
  var reactNativeFactory: RCTReactNativeFactory?

  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    let delegate = ReactNativeDelegate()
    let factory = RCTReactNativeFactory(delegate: delegate)
    delegate.dependencyProvider = RCTAppDependencyProvider()

    reactNativeDelegate = delegate
    reactNativeFactory = factory

    window = UIWindow(frame: UIScreen.main.bounds)

    factory.startReactNative(
      withModuleName: "DocAutiste",
      in: window,
      launchOptions: launchOptions
    )

    return true
  }
}

class ReactNativeDelegate: RCTDefaultReactNativeFactoryDelegate {
  override func sourceURL(for bridge: RCTBridge) -> URL? {
    self.bundleURL()
  }

  /// Port de Metro. 8081, son défaut, est déjà pris sur cette machine par un
  /// autre projet ; `RCTBundleURLProvider` ne connaît que celui-là tant qu'on
  /// ne le lui dit pas.
  private static let metroPort = 4810

  /// Machine qui sert le bundle.
  ///
  /// Sur simulateur, `localhost` désigne le Mac et convient. Sur un téléphone
  /// physique il désigne le téléphone : il faut l'adresse du Mac sur le réseau,
  /// que React Native inscrit dans `ip.txt` au moment de la compilation. Sans
  /// cela l'appareil ne joint ni Metro ni l'API, et retombe en silence sur son
  /// bundle embarqué — ce qui donne une application figée à la dernière
  /// compilation, sans qu'aucune erreur ne le signale.
  private static var packagerHost: String {
#if targetEnvironment(simulator)
    return "localhost"
#else
    guard
      let chemin = Bundle.main.path(forResource: "ip", ofType: "txt"),
      let brut = try? String(contentsOfFile: chemin, encoding: .utf8)
    else {
      return "localhost"
    }
    let adresse = brut.trimmingCharacters(in: .whitespacesAndNewlines)
    return adresse.isEmpty ? "localhost" : adresse
#endif
  }

  override func bundleURL() -> URL? {
#if DEBUG
    RCTBundleURLProvider.sharedSettings().jsLocation =
      "\(ReactNativeDelegate.packagerHost):\(ReactNativeDelegate.metroPort)"
    return RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
#else
    return Bundle.main.url(forResource: "main", withExtension: "jsbundle")
#endif
  }
}
