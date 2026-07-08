export const metadata = {
  title: 'Scout',
  description: 'Prospecting and enrichment pipeline.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
