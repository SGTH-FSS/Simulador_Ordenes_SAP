/** @type {import('next').NextConfig} */
const nextConfig = {
  outputFileTracingIncludes: {
    "/api/chat": ["./fixtures/**/*", "./agent/**/*", "./src/knowledge/**/*"],
  },
}

export default nextConfig
