/** @type {import('next').NextConfig} */
// The photo bucket, so the site can serve small copies of its pictures: a chat
// app drops a link preview whose picture is large or slow to fetch.
const bucketHost = process.env.S3_BUCKET && process.env.S3_REGION ? `${process.env.S3_BUCKET}.s3.${process.env.S3_REGION}.amazonaws.com` : "";

const nextConfig = {
  serverExternalPackages: ["better-sqlite3", "pg"],
  images: {
    remotePatterns: bucketHost ? [{ protocol: "https", hostname: bucketHost, pathname: "/listings/**" }] : []
  },
  turbopack: {
    root: process.cwd()
  }
};

export default nextConfig;
