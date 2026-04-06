import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { getToken } from './api';
import Login from './components/Login';
import Facility from './components/Facility';
import Device from './components/Device';
import Chat from './components/Chat';
import ChatHistory from './components/ChatHistory';
import Layout from './components/Layout';
import Settings from './components/Settings';
import Compare from './components/Compare';
import Register from './components/Register';
import Health from './components/Health';
import EnergyCost from './components/EnergyCost';
import { AuthProvider } from './AuthContext';

interface ProtectedRouteProps {
    children: React.ReactNode;
}

function ProtectedRoute({ children }: ProtectedRouteProps) {
    const hasToken = !!getToken();
    if (!hasToken) {
        return <Navigate to="/login" replace />;
    }
    return <Layout>{children}</Layout>;
}

export default function App() {
    const [isInitialized, setIsInitialized] = useState(false);

    useEffect(() => {
        // Check token existence to ensure routing guards work
        getToken();
        setIsInitialized(true);
    }, []);

    if (!isInitialized) {
        return null;
    }

    return (
        <AuthProvider>
            <BrowserRouter>
                <Routes>
                    <Route path="/login" element={<Login />} />
                    <Route path='/register' element={<Register />} />

                    <Route
                        path="/facility"
                        element={
                            <ProtectedRoute>
                                <Facility />
                            </ProtectedRoute>
                        }
                    />
                    <Route
                        path="/device/:deviceId"
                        element={
                            <ProtectedRoute>
                                <Device />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/chat"
                        element={
                            <ProtectedRoute>
                                <Chat />
                            </ProtectedRoute>
                        }
                    />          

                    <Route
                        path="/chathistory"
                        element={
                            <ProtectedRoute>
                                <ChatHistory />
                            </ProtectedRoute>
                        }
                    />  

                    <Route
                        path="/settings"
                        element={
                            <ProtectedRoute>
                                <Settings />
                            </ProtectedRoute>
                        }
                    />

                    <Route 
                        path="/compare"
                        element={
                            <ProtectedRoute>
                                <Compare />
                            </ProtectedRoute>
                        }
                    />       

                    <Route 
                        path="/health"
                        element={
                            <ProtectedRoute>
                                <Health />
                            </ProtectedRoute>
                        }
                    />     

                    <Route 
                        path="/energycost"
                        element={
                            <ProtectedRoute>
                                <EnergyCost />
                            </ProtectedRoute>
                        }
                    />                          

                    <Route path="/" element={<Navigate to="/login" replace />} />
                </Routes>
            </BrowserRouter>
        </AuthProvider>
    );
}