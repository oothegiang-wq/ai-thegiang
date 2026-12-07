export const metadata = {
  title: "AI-TheGiang",
  description: "Máy chủ web AI-TheGiang",
};

export default function RootLayout({ children }) {
  return (
    <html lang="vi">
      <body style={{ margin: 0 }}>{children}</body>
    </html>
  );
}
