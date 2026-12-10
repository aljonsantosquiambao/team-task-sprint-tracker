import api from "@/lib/api";
import type { User } from "@/types/auth";
import type { UserProfileUpdate } from "@/types/profile";

export const profileService = {
  async getProfile(): Promise<User> {
    const response = await api.get<User>("/auth/me");

    return response.data;
  },

  async updateProfile(
    payload: UserProfileUpdate
  ): Promise<User> {
    const response = await api.patch<User>(
      "/users/me",
      payload
    );

    return response.data;
  },
};
