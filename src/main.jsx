import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App.jsx';
import { UpdatePrompt } from './components/UpdatePrompt.jsx';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <>
    <App />
    <UpdatePrompt />
  </>
);
