// App entry: register the Android home-screen widget handlers before the app starts.
import { registerHomeScreenWidgets } from "./src/widgets/android-host";
import { ConfigureWidget } from "./src/widgets/ConfigureWidget";
import "expo-router/entry";

registerHomeScreenWidgets(ConfigureWidget);
