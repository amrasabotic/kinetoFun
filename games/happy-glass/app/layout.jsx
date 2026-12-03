import Script from 'next/script';
import './globals.css';

export const metadata = {
  title: 'Happy Glass',
  description: 'Guide water into the glass using hand gestures',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        {children}
        <Script
          strategy="beforeInteractive"
          src="/mediapipe/camera_utils-0.3.1675466862/camera_utils.js"
          crossOrigin="anonymous"
        />
        <Script
          strategy="beforeInteractive"
          src="/mediapipe/hands-0.4.1675469240/hands.js"
          crossOrigin="anonymous"
        />
      </body>
    </html>
  );
}
