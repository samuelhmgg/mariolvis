import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import LoginScreen from '../screens/LoginScreen';
import MainTabNavigator from './MainTabNavigator';
import ForceChangePasswordScreen from '../screens/ForceChangePasswordScreen';
import RegisterScreen from '../screens/RegisterScreen';
import ImportarCadafeScreen from '../screens/ImportarCadafeScreen';

const Stack = createNativeStackNavigator();

// Navegador raíz
export default function AppNavigator() {
    return (
        <Stack.Navigator
            initialRouteName="Login"
            screenOptions={{
                headerShown: false,
                animation: 'fade_from_bottom'
            }}
        >
            <Stack.Screen name="Login" component={LoginScreen} />
            <Stack.Screen name="Register" component={RegisterScreen} />
            <Stack.Screen name="Main" component={MainTabNavigator} />
            <Stack.Screen name="ForceChangePassword" component={ForceChangePasswordScreen} />
            <Stack.Screen name="ImportarCadafe" component={ImportarCadafeScreen} />
        </Stack.Navigator>
    );
}
