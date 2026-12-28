// App entry: sees to it that only the newest window runs the app, then starts it (expo-router).
require('./lib/newestWindow').oneWindowAtATime()
require('expo-router/entry')
