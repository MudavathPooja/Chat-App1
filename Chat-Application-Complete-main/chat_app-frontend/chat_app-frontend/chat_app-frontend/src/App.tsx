import React, { useState, useEffect, useRef } from 'react';
import {
  Box,
  Paper,
  TextField,
  Button,
  List,
  ListItem,
  Typography,
  AppBar,
  Toolbar,
  Chip,
  Card,
  CardContent,
  IconButton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Avatar,
  Badge,
  InputAdornment,
  Tooltip,
} from '@mui/material';
import {
  Send as SendIcon,
  Mic as MicIcon,
  Person as PersonIcon,
  Done as DoneIcon,
  DoneAll as DoneAllIcon,
  Lock as LockIcon,
} from '@mui/icons-material';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import io, { Socket } from 'socket.io-client';

const theme = createTheme({
  palette: {
    primary: { main: '#1976d2', light: '#42a5f5', dark: '#1565c0' },
    secondary: { main: '#9c27b0', light: '#ba68c8', dark: '#7b1fa2' },
    background: { default: '#f5f7fa', paper: '#ffffff' },
    text: { primary: '#2c3e50', secondary: '#7f8c8d' },
  },
  typography: {
    fontFamily: '"Inter", "Roboto", "Helvetica", "Arial", sans-serif',
    h6: { fontWeight: 600 },
  },
  shape: { borderRadius: 12 },
  components: {
    MuiCard: { styleOverrides: { root: { boxShadow: '0 2px 12px rgba(0,0,0,0.08)' } } },
    MuiButton: { styleOverrides: { root: { borderRadius: 25, textTransform: 'none', fontWeight: 600 } } },
  },
});

interface ChatMessage {
  id: string;
  userId: string;
  username: string;
  message: string;
  timestamp: number;
  type: 'text' | 'voice' | 'system';
  status: 'sent' | 'delivered' | 'read';
  readBy: string[];
}

interface User {
  id: string;
  username: string;
  status: string;
  joinTime: number;
}

const App: React.FC = () => {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [onlineUsers, setOnlineUsers] = useState<User[]>([]);
  const [currentMessage, setCurrentMessage] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginOpen, setLoginOpen] = useState(true);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [isRecording, setIsRecording] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    const newSocket = io('http://localhost:3001');
    setSocket(newSocket);

    newSocket.on('connect', () => {
      console.log('Connected to server');
      setConnected(true);
    });

    newSocket.on('disconnect', () => {
      console.log('Disconnected from server');
      setConnected(false);
      setAuthenticated(false);
    });

    newSocket.on('auth_success', (data: { user: User }) => {
      setAuthenticated(true);
      setLoginOpen(false);
      console.log('Authenticated successfully');
    });

    newSocket.on('auth_error', (data: { message: string }) => {
      alert(data.message);
    });

    newSocket.on('new_message', (message: ChatMessage) => {
      setMessages(prev => [...prev, message]);
      
      // Only auto-mark as delivered/read for messages from other users
      if (newSocket && message.userId !== newSocket.id) {
        // Auto-send delivery confirmation after a short delay
        setTimeout(() => {
          newSocket.emit('message_delivered', { messageId: message.id });
        }, 300);
        
        // Auto-mark as read after user has time to see it (2 seconds)
        setTimeout(() => {
          newSocket.emit('message_read', { messageId: message.id });
        }, 2000);
      }
    });

    newSocket.on('message_history', (history: ChatMessage[]) => {
      setMessages(history);
    });

    newSocket.on('online_users', (users: User[]) => {
      setOnlineUsers(users);
    });

    newSocket.on('message_status_update', (data: { messageId: string; status: string }) => {
      setMessages(prev => prev.map(msg => 
        msg.id === data.messageId 
          ? { ...msg, status: data.status as 'sent' | 'delivered' | 'read' }
          : msg
      ));
    });

    newSocket.on('user_typing', (data: { username: string; typing: boolean }) => {
      if (data.typing) {
        setTypingUsers(prev => 
          prev.includes(data.username) ? prev : [...prev, data.username]
        );
      } else {
        setTypingUsers(prev => prev.filter(user => user !== data.username));
      }
    });

    return () => {
      newSocket.close();
    };
  }, []);

  const handleLogin = () => {
    if (socket && username.trim() && password.trim()) {
      socket.emit('user_join', { username: username.trim(), password });
    }
  };

  const handleSendMessage = () => {
    if (socket && currentMessage.trim()) {
      socket.emit('send_message', { 
        message: currentMessage.trim(),
        type: 'text' 
      });
      setCurrentMessage('');
      
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
      socket.emit('typing_stop');
    }
  };

  const handleTyping = () => {
    if (!socket) return;

    socket.emit('typing_start');
    
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }
    
    typingTimeoutRef.current = setTimeout(() => {
      socket.emit('typing_stop');
    }, 2000);
  };

  const handleVoiceMessage = async () => {
    if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
      alert('Speech recognition not supported in this browser');
      return;
    }

    setIsRecording(true);
    
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const recognition = new SpeechRecognition();
    
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'en-US';

    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      if (socket) {
        socket.emit('voice_message', { transcription: transcript });
      }
      setIsRecording(false);
    };

    recognition.onerror = () => {
      setIsRecording(false);
      alert('Voice recognition error');
    };

    recognition.onend = () => {
      setIsRecording(false);
    };

    recognition.start();
  };

  const formatTime = (timestamp: number) => {
    return new Date(timestamp).toLocaleTimeString([], { 
      hour: '2-digit', 
      minute: '2-digit' 
    });
  };

  const formatMessageContent = (message: ChatMessage) => {
    if (message.type === 'voice') {
      return (
        <Box className="voice-message" sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <MicIcon fontSize="small" color="primary" />
          <span>{message.message}</span>
        </Box>
      );
    }
    return message.message;
  };

  // Status icon logic: gray ticks for sent/delivered, blue ticks when read
  const getStatusIcon = (message: ChatMessage) => {
    if (socket && message.userId === socket.id) {
      if (message.status === 'read') {
        return <DoneAllIcon sx={{ fontSize: 16, color: '#1976d2', ml: 0.5 }} />;
      } else {
        return <DoneAllIcon sx={{ fontSize: 16, color: 'rgba(255,255,255,0.7)', ml: 0.5 }} />;
      }
    }
    return null;
  };

  const getAvatarColor = (username: string) => {
    const colors = ['#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4', '#FFEAA7', '#DDA0DD', '#98D8C8', '#F7DC6F'];
    const index = username.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0) % colors.length;
    return colors[index];
  };

  // Login Dialog
  if (!authenticated) {
    return (
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <Box className="login-background">
          <Dialog 
            open={loginOpen} 
            maxWidth="sm" 
            fullWidth
            PaperProps={{
              className: 'login-dialog',
              sx: {
                borderRadius: 4,
                background: 'linear-gradient(145deg, #ffffff 0%, #f8f9fa 100%)',
              }
            }}
          >
            <DialogTitle sx={{ textAlign: 'center', pb: 1 }}>
              <Box className="login-header">
                <Box className="chat-logo">💬</Box>
                <Typography variant="h4" component="h2" className="gradient-text" fontWeight="bold">
                  Elite Chat
                </Typography>
                <Typography variant="subtitle1" color="textSecondary" sx={{ mt: 1 }}>
                  Connect with your team instantly
                </Typography>
              </Box>
            </DialogTitle>
            <DialogContent sx={{ px: 4 }}>
              <Box sx={{ mt: 2 }}>
                <TextField
                  fullWidth
                  label="Username"
                  value={username}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setUsername(e.target.value)}
                  margin="normal"
                  variant="outlined"
                  className="modern-input"
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <PersonIcon color="primary" />
                      </InputAdornment>
                    ),
                  }}
                  onKeyPress={(e: React.KeyboardEvent<HTMLInputElement>) => e.key === 'Enter' && document.getElementById('password-field')?.focus()}
                />
                <TextField
                  fullWidth
                  label="Password"
                  type="password"
                  value={password}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPassword(e.target.value)}
                  margin="normal"
                  variant="outlined"
                  className="modern-input"
                  id="password-field"
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <LockIcon color="primary" />
                      </InputAdornment>
                    ),
                  }}
                  onKeyPress={(e: React.KeyboardEvent<HTMLInputElement>) => e.key === 'Enter' && handleLogin()}
                />
              </Box>
            </DialogContent>
            <DialogActions sx={{ p: 4, pt: 2 }}>
              <Button 
                onClick={handleLogin} 
                variant="contained" 
                fullWidth
                size="large"
                className="login-button"
                disabled={!connected || !username.trim() || !password.trim()}
                sx={{
                  py: 1.5,
                  background: 'linear-gradient(45deg, #1976d2 30%, #42a5f5 90%)',
                  '&:hover': {
                    background: 'linear-gradient(45deg, #1565c0 30%, #1976d2 90%)',
                  }
                }}
              >
                {connected ? '🚀 Join Elite Chat' : '⏳ Connecting...'}
              </Button>
            </DialogActions>
          </Dialog>
        </Box>
      </ThemeProvider>
    );
  }

  // Main Chat Interface
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Box className="chat-container">
        {/* Header */}
        <AppBar position="static" className="chat-header" elevation={0}>
          <Toolbar sx={{ background: 'linear-gradient(45deg, #1976d2 30%, #1565c0 90%)' }}>
            <Avatar 
              sx={{ 
                bgcolor: getAvatarColor(username),
                mr: 2,
                width: 40,
                height: 40,
                fontSize: '1.2rem',
                fontWeight: 'bold'
              }}
            >
              {username.charAt(0).toUpperCase()}
            </Avatar>
            <Box sx={{ flexGrow: 1 }}>
              <Typography variant="h6" className="header-title">
                Elite Chat
              </Typography>
              <Typography variant="caption" sx={{ opacity: 0.8 }}>
                Welcome, {username}
              </Typography>
            </Box>
            
            <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
              <Badge badgeContent={onlineUsers.length} color="secondary">
                <Chip 
                  icon={<PersonIcon />} 
                  label="Online"
                  className="status-chip"
                  size="small"
                />
              </Badge>
            </Box>
          </Toolbar>
        </AppBar>

        {/* Main Content - Full Width Chat */}
        <Box sx={{ 
          display: 'flex', 
          flexGrow: 1, 
          height: 'calc(100vh - 64px)',
          p: 2
        }}>
          {/* Chat Area - Now takes full width */}
          <Box sx={{ 
            width: '100%',
            display: 'flex', 
            flexDirection: 'column',
            gap: 2
          }}>
            {/* Messages */}
            <Paper className="messages-paper" elevation={0} sx={{
              flexGrow: 1,
              overflow: 'auto',
              background: 'linear-gradient(145deg, #ffffff 0%, #f8f9fa 100%)',
              borderRadius: '20px',
              border: '1px solid rgba(255, 255, 255, 0.8)',
              backdropFilter: 'blur(10px)'
            }}>
              <List sx={{ px: 1, py: 1 }}>
                {messages.map((message, index) => (
                  <ListItem 
                    key={message.id}
                    className={`message-item ${message.type}`}
                    sx={{
                      display: 'flex',
                      justifyContent: message.type === 'system' ? 'center' : 
                                     (socket && message.userId === socket.id ? 'flex-end' : 'flex-start'),
                      py: 0.5,
                      px: 1,
                    }}
                  >
                    <Card 
                      className={`message-card ${socket && message.userId === socket.id ? 'own-message' : 'other-message'}`}
                      sx={{
                        maxWidth: message.type === 'system' ? 'auto' : '70%',
                        minWidth: message.type === 'system' ? 'auto' : '120px',
                        width: 'auto',
                      }}
                    >
                      <CardContent className="message-content">
                        {/* Show sender info only for other users' messages */}
                        {message.type !== 'system' && socket && message.userId !== socket.id && (
                          <Box sx={{ display: 'flex', alignItems: 'center', mb: 0.5 }}>
                            <Avatar 
                              sx={{ 
                                bgcolor: getAvatarColor(message.username),
                                width: 20,
                                height: 20,
                                fontSize: '0.7rem',
                                mr: 0.5
                              }}
                            >
                              {message.username.charAt(0).toUpperCase()}
                            </Avatar>
                            <Typography 
                              variant="caption" 
                              className="message-sender"
                              fontWeight="600"
                              sx={{ fontSize: '0.7rem' }}
                            >
                              {message.username}
                            </Typography>
                          </Box>
                        )}
                        
                        <Typography variant="body2" className="message-text" sx={{ mb: 0.5 }}>
                          {formatMessageContent(message)}
                        </Typography>
                        
                        {/* Message footer with time and status - NO CLOCK ICON */}
                        <Box className="message-footer" sx={{ 
                          display: 'flex', 
                          justifyContent: socket && message.userId === socket.id ? 'flex-end' : 'flex-start',
                          alignItems: 'center', 
                          gap: 0.5,
                          mt: 0.5
                        }}>
                          <Typography variant="caption" className="message-time" sx={{ 
                            fontSize: '0.65rem', 
                            opacity: 0.8,
                            color: socket && message.userId === socket.id ? 'rgba(255,255,255,0.8)' : 'inherit'
                          }}>
                            {formatTime(message.timestamp)}
                          </Typography>
                          {getStatusIcon(message)}
                        </Box>
                      </CardContent>
                    </Card>
                  </ListItem>
                ))}
              </List>
              
              {/* Typing Indicator */}
              {typingUsers.length > 0 && (
                <Box className="typing-indicator">
                  <Box className="typing-dots">
                    <span></span>
                    <span></span>
                    <span></span>
                  </Box>
                  <Typography variant="caption" sx={{ ml: 1 }}>
                    {typingUsers.join(', ')} {typingUsers.length === 1 ? 'is' : 'are'} typing...
                  </Typography>
                </Box>
              )}
              
              <div ref={messagesEndRef} />
            </Paper>

            {/* Message Input */}
            <Paper className="input-container" elevation={0} sx={{
              background: 'linear-gradient(145deg, #ffffff, #f8f9fa)',
              borderRadius: '20px',
              border: '1px solid rgba(255, 255, 255, 0.8)',
              backdropFilter: 'blur(10px)'
            }}>
              <Box className="input-box" sx={{
                display: 'flex',
                gap: 1,
                alignItems: 'center',
                padding: 2
              }}>
                <TextField
                  fullWidth
                  placeholder="Type your message..."
                  value={currentMessage}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                    setCurrentMessage(e.target.value);
                    handleTyping();
                  }}
                  onKeyPress={(e: React.KeyboardEvent<HTMLInputElement>) => e.key === 'Enter' && handleSendMessage()}
                  variant="outlined"
                  className="message-input"
                  size="small"
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      borderRadius: '25px',
                      background: 'rgba(255, 255, 255, 0.8)',
                      backdropFilter: 'blur(10px)'
                    }
                  }}
                />
                <Tooltip title={isRecording ? "Recording..." : "Voice message"}>
                  <IconButton 
                    className={`voice-button ${isRecording ? 'recording' : ''}`}
                    onClick={handleVoiceMessage}
                    disabled={isRecording}
                    sx={{
                      background: 'linear-gradient(45deg, #ff5722, #ff7043)',
                      color: 'white',
                      '&:hover': {
                        background: 'linear-gradient(45deg, #f4511e, #ff5722)'
                      }
                    }}
                  >
                    <MicIcon />
                  </IconButton>
                </Tooltip>
                <Button 
                  variant="contained" 
                  onClick={handleSendMessage}
                  disabled={!currentMessage.trim()}
                  className="send-button"
                  endIcon={<SendIcon />}
                  sx={{
                    borderRadius: '20px',
                    background: 'linear-gradient(45deg, #1976d2, #42a5f5)',
                    '&:hover': {
                      background: 'linear-gradient(45deg, #1565c0, #1976d2)'
                    }
                  }}
                >
                  Send
                </Button>
              </Box>
            </Paper>
          </Box>
        </Box>
      </Box>
    </ThemeProvider>
  );
};

export default App;