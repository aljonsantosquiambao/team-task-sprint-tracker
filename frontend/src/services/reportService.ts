
import api from "@/lib/api";

import type {
  AccomplishmentReportRequest,
  AccomplishmentReportResponse,
  AccomplishmentReportExportRequest,
  AccomplishmentReportApiResponse,
} from "@/types/report";

export const reportService = {
  async getAccomplishments(
    filters: AccomplishmentReportRequest
  ): Promise<AccomplishmentReportResponse> {
    const response =
      await api.get<AccomplishmentReportApiResponse>(
        "/reports/accomplishments",
        {
          params: {
            start_date: filters.start_date,
            end_date: filters.end_date,
            user_id: filters.user_id || undefined,
          },
        }
      );

    return response.data.data;
  },

  async exportAccomplishments(
    payload: AccomplishmentReportExportRequest
  ): Promise<Blob> {
    const response = await api.post<Blob>(
      "/reports/accomplishments/export",
      payload,
      {
        responseType: "blob",
        timeout: 60000,
      }
    );

    return response.data;
  },

  async downloadAccomplishments(
    payload: AccomplishmentReportExportRequest
  ): Promise<void> {
    const blob =
      await reportService.exportAccomplishments(payload);

    const url = window.URL.createObjectURL(blob);

    const filename =
      `Accomplishment_Report_${payload.start_date}_${payload.end_date}.pdf`;

    const link = document.createElement("a");

    link.href = url;
    link.download = filename;

    document.body.appendChild(link);

    link.click();
    link.remove();

    window.setTimeout(() => {
      window.URL.revokeObjectURL(url);
    }, 1000);
  },
};
