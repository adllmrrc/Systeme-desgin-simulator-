export const metadata = {
  title: "System Design Simulator",
  description: "Interactive architecture builder + runtime simulator"
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "Inter, Arial, sans-serif" }}>{children}</body>
    </html>
  );
}
