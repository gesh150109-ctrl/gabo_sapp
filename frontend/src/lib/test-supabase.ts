import { supabase } from "./supabase";

export async function testSupabaseConnection(): Promise<void> {
  const { error } = await supabase.auth.getSession();

  if (error) {
    throw new Error(`Error conectando con Supabase: ${error.message}`);
  }

  console.log("Conexión con Supabase correcta");
}