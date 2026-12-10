
import api from "@/lib/api";

import type {
  ReportHistory,
  ReportHistoryCreate,
  ReportHistoryUpdate,
  ReportHistoryList,
  ReportHistoryFilters,
  ReportHistoryApiResponse,
} from "@/types/reportHistory";

const BASE_URL = "/reports/history";

export const reportHistoryService = {
  async getReports(
    filters: ReportHistoryFilters = {}
  ): Promise<ReportHistoryList> {
    const response = await api.get<
      ReportHistoryApiResponse<ReportHistoryList>
    >(BASE_URL, {
      params: filters,
    });

    return response.data.data;
  },

  async getReport(reportId: string): Promise<ReportHistory> {
    const response = await api.get<
      ReportHistoryApiResponse<ReportHistory>
    >(`${BASE_URL}/${reportId}`);

    return response.data.data;
  },

  async createReport(
    payload: ReportHistoryCreate
  ): Promise<ReportHistory> {
    const response = await api.post<
      ReportHistoryApiResponse<ReportHistory>
    >(BASE_URL, payload);

    return response.data.data;
  },

  async updateReport(
    reportId: string,
    payload: ReportHistoryUpdate
  ): Promise<ReportHistory> {
    const response = await api.put<
      ReportHistoryApiResponse<ReportHistory>
    >(`${BASE_URL}/${reportId}`, payload);

    return response.data.data;
  },

  async finalizeReport(
    reportId: string
  ): Promise<ReportHistory> {
    const response = await api.post<
      ReportHistoryApiResponse<ReportHistory>
    >(`${BASE_URL}/${reportId}/finalize`);

    return response.data.data;
  },

  async duplicateReport(
    reportId: string
  ): Promise<ReportHistory> {
    const response = await api.post<
      ReportHistoryApiResponse<ReportHistory>
    >(`${BASE_URL}/${reportId}/duplicate`);

    return response.data.data;
  },

  async deleteReport(reportId: string): Promise<void> {
    await api.delete(`${BASE_URL}/${reportId}`);
  },

  async exportReport(reportId: string): Promise<Blob> {
    const response = await api.get<Blob>(
      `${BASE_URL}/${reportId}/export`,
      {
        responseType: "blob",
        timeout: 60000,
      }
    );

    return response.data;
  },

  async downloadReport(
    reportId: string,
    startDate: string,
    endDate: string
  ): Promise<void> {
    const blob = await this.exportReport(reportId);

    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download =
      `Accomplishment_Report_${startDate}_${endDate}_${reportId}.pdf`;

    document.body.appendChild(link);
    link.click();
    link.remove();

    window.setTimeout(() => {
      window.URL.revokeObjectURL(url);
    }, 1000);
  },
};
