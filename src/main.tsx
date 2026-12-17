import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import './index.css'
import App from './App.tsx'
import AdminPage from './pages/AdminPage.tsx'
import MusicPage from './pages/MusicPage.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Routes>
        <Route path="/" element={<App />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/music" element={<MusicPage />} />
        <Route path="/musicplay" element={<MusicPage />} />
        <Route path="/:code" element={<App />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
)
