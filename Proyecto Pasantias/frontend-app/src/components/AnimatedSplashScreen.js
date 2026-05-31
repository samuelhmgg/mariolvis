import React, { useEffect, useRef } from 'react';
import { StyleSheet, Animated, View, Dimensions, Easing, Text, StatusBar } from 'react-native';

import { useTheme } from '../context/ThemeContext';

const { width, height } = Dimensions.get('screen'); // Usamos screen en lugar de window para capturar toda la pantalla

const AnimatedSplashScreen = ({ onAnimationFinished }) => {
  const { colors, isDark } = useTheme();
  const rotateAnim = useRef(new Animated.Value(0)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const containerOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    // 1. Aparecer suavemente
    Animated.parallel([
      Animated.timing(opacityAnim, {
        toValue: 1,
        duration: 800,
        useNativeDriver: true,
      }),
      Animated.timing(textOpacity, {
        toValue: 1, // Ahora va hasta 1 para verse más claro y junto con el logo
        duration: 800, // Entra exactamente al mismo tiempo y a la misma velocidad
        useNativeDriver: true,
      })
    ]).start();

    // 2. Rotación infinita lenta
    Animated.loop(
      Animated.timing(rotateAnim, {
        toValue: 1,
        duration: 3500,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    ).start();

    // 3. Temporizador ajustado
    const timer = setTimeout(() => {
        Animated.parallel([
            Animated.timing(opacityAnim, {
                toValue: 0,
                duration: 500, // Salida suave y rápida
                useNativeDriver: true,
            }),
            Animated.timing(textOpacity, {
                toValue: 0,
                duration: 500, 
                useNativeDriver: true,
            }),
            Animated.timing(containerOpacity, {
                toValue: 0,
                duration: 500, // Desvanece el fondo completo
                useNativeDriver: true,
            })
        ]).start(() => {
            if (onAnimationFinished) onAnimationFinished();
        });
    }, 1500); // 1.5 segundos de presencia

    return () => clearTimeout(timer);
  }, []);

  const spin = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <Animated.View style={[styles.container, { backgroundColor: colors.background, opacity: containerOpacity }]}>
      <StatusBar translucent backgroundColor="transparent" barStyle={isDark ? "light-content" : "dark-content"} />
      
      {/* Contenedor del logo sin fondo adicional */}
      <View style={styles.logoWrapper}>
        <Animated.Image
          source={require('../../assets/logoCorpoelec.png')}
          style={[
            styles.logo,
            {
              opacity: opacityAnim,
              transform: [{ rotate: spin }],
            },
          ]}
          resizeMode="contain"
        />
      </View>

      <Animated.View style={[styles.footer, { opacity: textOpacity }]}>
        <Text style={[styles.appName, { color: colors.primary }]}>ACRUX</Text>
        <Text style={[styles.loadingText, { color: colors.textSecondary }]}>Corpoelec</Text>
      </Animated.View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: width,
    height: height,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: 9999,
  },
  logoWrapper: {
    width: width * 0.45,
    height: width * 0.45,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logo: {
    width: width * 0.35,
    height: width * 0.35,
    borderRadius: (width * 0.35) / 2, // Recorte de emergencia
    overflow: 'hidden',
    backgroundColor: 'transparent',
  },
  footer: {
    position: 'absolute',
    bottom: 50,
    alignItems: 'center',
  },
  appName: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#003366',
    letterSpacing: 4,
    marginBottom: 5,
  },
  loadingText: {
    fontSize: 12,
    color: '#666666',
    textTransform: 'uppercase',
    letterSpacing: 1,
    opacity: 0.8,
  }
});

export default AnimatedSplashScreen;
