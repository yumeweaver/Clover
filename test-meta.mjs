import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  "https://yvjqqkmgvlghcsxfnlyw.supabase.co",
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inl2anFxa21ndmxnaGNzeGZubHl3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE1OTQ5NzIsImV4cCI6MjA5NzE3MDk3Mn0.1XQIW9hR6d4n1pWuZ-siAd3da18Un9k9COLD0o23q1Q"
);

async function test() {
  console.log("Signing up test user...");
  const email = `test${Date.now()}@example.com`;
  const { data: authData, error: authErr } = await supabase.auth.signUp({
    email,
    password: "password123",
  });

  if (authErr) {
    console.error("Sign up failed:", authErr.message);
    return;
  }

  const userId = authData.user?.id;
  console.log("Logged in as:", userId);

  console.log("Testing insert into meta...");
  const { error: insertErr } = await supabase.from("meta").upsert([
    {
      key: "onboardingComplete",
      userId: userId,
      value: true,
      updatedAt: Date.now(),
    }
  ], { onConflict: "key" });

  if (insertErr) {
    console.error("Insert failed:", insertErr);
  } else {
    console.log("Insert succeeded!");
    
    // Now test a second user doing the same insert
    console.log("Signing up second test user...");
    const { data: authData2 } = await supabase.auth.signUp({
      email: `test2${Date.now()}@example.com`,
      password: "password123",
    });
    
    const { error: insertErr2 } = await supabase.from("meta").upsert([
      {
        key: "onboardingComplete",
        userId: authData2.user?.id,
        value: true,
        updatedAt: Date.now(),
      }
    ], { onConflict: "key" });
    
    if (insertErr2) {
      console.error("Insert user 2 failed:", insertErr2);
    } else {
      console.log("Insert user 2 succeeded!");
    }
  }

  // Cleanup
  console.log("Done.");
}

test();
