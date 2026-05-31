import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { 
  useFonts,
  Outfit_400Regular,
  Outfit_700Bold,
  Outfit_900Black 
} from '@expo-google-fonts/outfit';

import AppNavigator from './src/navigation/AppNavigator';
import { initDatabase } from './src/database/database';
import AnimatedSplashScreen from './src/components/AnimatedSplashScreen';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { NotificationProvider } from './src/context/NotificationContext';

// Mantenemos el splash del sistema visible
SplashScreen.preventAutoHideAsync().catch(() => {});

import { navigationRef } from './src/navigation/navigationService';

function AppContent() {
  const { colors } = useTheme();
  return (
    <NavigationContainer ref={navigationRef}>
      <StatusBar style={colors.statusBarStyle} />
      <AppNavigator />
    </NavigationContainer>
  );
}

export default function App() {
  const [isAppReady, setIsAppReady] = useState(false);
  const [isAnimationFinished, setIsAnimationFinished] = useState(false);
  const [shouldRenderApp, setShouldRenderApp] = useState(false);

  // Cargamos las fuentes de Google
  let [fontsLoaded] = useFonts({
    'Outfit-Regular': Outfit_400Regular,
    'Outfit-Bold': Outfit_700Bold,
    'Outfit-Black': Outfit_900Black,
  });

  useEffect(() => {
    async function prepare() {
      try {
        await initDatabase();
      } catch (e) {
        console.warn(e);
      } finally {
        setIsAppReady(true);
      }
    }
    prepare();
  }, []);

  // Esperar a que la base de datos Y las fuentes estén listas
  const appReadyState = isAppReady && fontsLoaded;

  // Retrasamos unos milisegundos la carga de la navegación pesada
  // Esto libera el procesador para que la pantalla de carga aparezca instantáneamente
  useEffect(() => {
    if (appReadyState) {
      const timer = setTimeout(() => {
        setShouldRenderApp(true);
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [appReadyState]);

  return (
    <NotificationProvider>
      <ThemeProvider>
        <View style={{ flex: 1 }}>
          {shouldRenderApp && <AppContent />}
          
          {!isAnimationFinished && (
            <View 
              style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, zIndex: 9999 }} 
              onLayout={() => SplashScreen.hideAsync().catch(()=>{})}
            >
              <AnimatedSplashScreen 
                onAnimationFinished={() => setIsAnimationFinished(true)} 
              />
            </View>
          )}
        </View>
      </ThemeProvider>
    </NotificationProvider>
  );
}
