import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';

/**
 * Navegador de Pestañas Principal (Bottom Tab Navigator).
 * Define y renderiza el menú inferior flotante ('Tabs') de la aplicación,
 * configurando los iconos, estilos, y enrutando las 5 pantallas principales:
 * Inicio, Consultar, Agregar, Historial, y Gestion de Usuarios.
 */

import { View, TouchableOpacity, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import HomeScreen from '../screens/HomeScreen';
import BuscarNomenclaturasScreen from '../screens/BuscarNomenclaturasScreen';
import AgregarNomenclaturaScreen from '../screens/AgregarNomenclaturaScreen';
import HistorialOperacionesScreen from '../screens/HistorialOperacionesScreen';
import GestionUsuarioScreen from '../screens/GestionUsuarioScreen';
import { useTheme } from '../context/ThemeContext';

const Tab = createBottomTabNavigator();

// Botón personalizado para la pestaña central (estilo flotante/FAB)
const AddButton = ({ onPress, color }) => (
    <TouchableOpacity
        onPress={onPress}
        style={{
            marginBottom: 20,
            backgroundColor: color,
            width: 65,
            height: 65,
            borderRadius: 32.5,
            justifyContent: 'center',
            alignItems: 'center',
            elevation: 8,
            shadowColor: color,
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.4,
            shadowRadius: 10,
            borderWidth: 3,
            borderColor: 'rgba(255,255,255,0.3)',
        }}
    >
        <Ionicons name="add" size={32} color="#FFFFFF" />
    </TouchableOpacity>
);

// Componente para envolver los botones estándar de la barra de pestañas
function TabBarButton({ children, onPress, ...rest }) {
    return (
        <TouchableOpacity
            onPress={onPress}
            style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
            {...rest}
        >
            {children}
        </TouchableOpacity>
    );
}

// Navegador principal con pestañas, recibe datos del usuario logueado
export default function MainTabNavigator({ route }) {
    // Extraer datos del usuario desde los parámetros de navegación
    const user = route.params?.user || {};
    const { colors, isDark } = useTheme();
    const insets = useSafeAreaInsets();

    const BASE_TAB_HEIGHT = Platform.OS === 'ios' ? 70 : 65;
    const tabHeight = BASE_TAB_HEIGHT + insets.bottom;

    return (
        <Tab.Navigator
            screenOptions={({ route }) => ({
                headerShown: false,
                tabBarShowLabel: true,
                tabBarActiveTintColor: colors.tabBarActive,
                tabBarInactiveTintColor: colors.tabBarInactive,
                tabBarStyle: {
                    height: tabHeight,
                    paddingBottom: insets.bottom > 0 ? insets.bottom - 5 : 10,
                    paddingTop: 10,
                    backgroundColor: colors.tabBarBg,
                    borderTopWidth: 0.5,
                    borderLeftWidth: 0.5,
                    borderRightWidth: 0.5,
                    borderColor: isDark ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.5)',
                    elevation: 20,
                    shadowColor: colors.tabBarShadow,
                    shadowOffset: { width: 0, height: -4 },
                    shadowOpacity: 0.1,
                    shadowRadius: 12,
                    borderTopLeftRadius: 25,
                    borderTopRightRadius: 25,
                    position: 'absolute',
                },
                tabBarLabelStyle: {
                    fontSize: 11,
                    fontWeight: '600',
                    marginBottom: 5,
                },
                // Renderiza los iconos basándose en el nombre de la ruta
                tabBarIcon: ({ focused, color, size }) => {
                    let iconName;

                    if (route.name === 'Home') {
                        iconName = focused ? 'home' : 'home-outline';
                    } else if (route.name === 'Consultar') {
                        iconName = focused ? 'search' : 'search-outline';
                    } else if (route.name === 'AgregarNomenclatura') {
                        // Manejo por separado
                        return null;
                    } else if (route.name === 'HistorialOperaciones') {
                        iconName = focused ? 'list' : 'list-outline';
                    } else if (route.name === 'GestionUsuario') {
                        iconName = focused ? 'people' : 'people-outline';
                    }

                    return <Ionicons name={iconName} size={size} color={color} />;
                },
                // Personalizacion del botón según la ruta; usa AddButton para 'AgregarNomenclatura'
                tabBarButton: (props) => {
                    if (route.name === 'AgregarNomenclatura') {
                        return (
                            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                                <AddButton
                                    onPress={props.onPress}
                                    color={colors.primary}
                                />
                            </View>
                        );
                    }
                    return <TabBarButton {...props} />;
                },
            })}
        >
            <Tab.Screen
                name="Home"
                component={HomeScreen}
                initialParams={{ user }}
                options={{
                    tabBarLabel: 'Inicio',
                }}
            />
            <Tab.Screen
                name="Consultar"
                component={BuscarNomenclaturasScreen}
                initialParams={{ user }}
                options={{
                    tabBarLabel: 'Consultar',
                }}
            />
            <Tab.Screen
                name="AgregarNomenclatura"
                component={AgregarNomenclaturaScreen}
                initialParams={{ user }}
                options={{
                    tabBarLabel: '',
                }}
            />
            <Tab.Screen
                name="HistorialOperaciones"
                component={HistorialOperacionesScreen}
                initialParams={{ user }}
                options={{
                    tabBarLabel: 'Historial',
                }}
            />
            <Tab.Screen
                name="GestionUsuario"
                component={GestionUsuarioScreen}
                initialParams={{ user }}
                options={{
                    tabBarLabel: 'Usuarios',
                }}
            />
        </Tab.Navigator>
    );
}
