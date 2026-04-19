import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { getToken } from './api';
import Login from './components/Login';
import Facility from './components/Facility';
import Device from './components/Device';
import Chat from './components/Chat';
import ChatA2A from './components/ChatA2A';
import ChatHistory from './components/ChatHistory';
import EmailHistory from './components/EmailHistory';
import Billing from './components/Billing';
import Report from './components/Report';
import BillingReports from './components/BillingReports';
import CSuiteReports from './components/CSuiteReports';
import Scheduler from './components/Scheduler';
import Layout from './components/Layout';
import Settings from './components/Settings';
import Compare from './components/Compare';
import Register from './components/Register';
import ForgotPassword from './components/ForgotPassword';
import ResetPassword from './components/ResetPassword';
import OAuthCallback from './components/OAuthCallback';
import Health from './components/Health';
import EnergyCost from './components/EnergyCost';
import RequirePermission from './components/RequirePermission';
import AdminUsers from './components/AdminUsers';
import AdminFacilities from './components/AdminFacilities';
import AdminDevices from './components/AdminDevices';
import Dashboard from './components/Dashboard';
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
                    <Route path='/forgot-password' element={<ForgotPassword />} />
                    <Route path='/reset-password' element={<ResetPassword />} />
                    <Route path='/oauth-callback' element={<OAuthCallback />} />

                    <Route
                        path="/dashboard"
                        element={
                            <ProtectedRoute>
                                <Dashboard />
                            </ProtectedRoute>
                        }
                    />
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
                                <RequirePermission permission="run:chat">
                                    <Chat />
                                </RequirePermission>
                            </ProtectedRoute>
                        }
                    />   

                    <Route
                        path="/chat-a2a"
                        element={
                            <ProtectedRoute>
                                <RequirePermission permission="run:chat">
                                    <ChatA2A />
                                </RequirePermission>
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
                        path="/emailhistory"
                        element={
                            <ProtectedRoute>
                                <EmailHistory />
                            </ProtectedRoute>
                        }
                    />                      

                    <Route
                        path="/billing"
                        element={
                            <ProtectedRoute>
                                <RequirePermission permission="read:billing">
                                    <Billing />
                                </RequirePermission>
                            </ProtectedRoute>
                        }
                    />                      

                    <Route
                        path="/scheduler"
                        element={
                            <ProtectedRoute>
                                <RequirePermission permission="read:scheduler">
                                    <Scheduler />
                                </RequirePermission>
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
                                <RequirePermission permission="read:billing">
                                    <EnergyCost />
                                </RequirePermission>
                            </ProtectedRoute>
                        }
                    />        

                    <Route 
                        path="/report"
                        element={
                            <ProtectedRoute>
                                <RequirePermission permission="run:reports">
                                    <Report />
                                </RequirePermission>
                            </ProtectedRoute>
                        }
                    />        

                    <Route 
                        path="/reports/csuite"
                        element={
                            <ProtectedRoute>
                                <RequirePermission permission="run:reports">
                                    <CSuiteReports />
                                </RequirePermission>
                            </ProtectedRoute>
                        }
                    />                                                

                    <Route 
                        path="/reports/billing"
                        element={
                            <ProtectedRoute>
                                <RequirePermission permission="read:billing">
                                    <BillingReports />
                                </RequirePermission>
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/admin/users"
                        element={
                            <ProtectedRoute>
                                <RequirePermission permission="manage:users">
                                    <AdminUsers />
                                </RequirePermission>
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/admin/facilities"
                        element={
                            <ProtectedRoute>
                                <RequirePermission permission="manage:facilities">
                                    <AdminFacilities />
                                </RequirePermission>
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/admin/devices"
                        element={
                            <ProtectedRoute>
                                <RequirePermission permission="manage:system">
                                    <AdminDevices />
                                </RequirePermission>
                            </ProtectedRoute>
                        }
                    />

                    <Route path="/" element={<Navigate to="/login" replace />} />
                </Routes>
            </BrowserRouter>
        </AuthProvider>
    );
}