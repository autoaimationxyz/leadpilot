FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd -m pilot && mkdir /data && chown pilot /data
COPY api/ ./api/
COPY rules.json sample.csv LeadPilot-Demo.html ./
ENV LEAD_DB=/data/leads.db HOST=0.0.0.0
USER pilot
EXPOSE 8741
CMD ["python","-m", "api.app"]
